import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppDB, DATA_TABLES, setMeta } from '../db/db';
import { loadNote, saveNote } from '../db/notes';
import {
  BACKUP_FORMAT,
  BackupError,
  backupFileName,
  createBackup,
  importBackupText,
  parseBackup,
  restoreBackup,
  serializeBackup,
  type BackupFile,
  type Migration,
} from './format';

let counter = 0;
let database: AppDB;

beforeEach(async () => {
  // Jede Prüfung bekommt eine eigene, leere Datenbank.
  database = new AppDB(`test-${++counter}`);
  await database.open();
});

afterEach(async () => {
  await database.delete();
});

const FIXED = new Date('2027-09-15T10:30:00.000Z');

describe('Daten sichern', () => {
  it('schreibt Kennung, Formatnummer, Zeitpunkt und die Notiz in die Sicherung', async () => {
    await saveNote(database, 'TEST Fleckerl für Rolle 3', FIXED);
    const backup = await createBackup(database, FIXED);

    expect(backup.app).toBe('stoff-app');
    expect(backup.format).toBe(BACKUP_FORMAT);
    expect(backup.createdAt).toBe(FIXED.toISOString());
    expect(backup.data.notes).toEqual([
      { id: 'notiz', text: 'TEST Fleckerl für Rolle 3', updatedAt: FIXED.toISOString() },
    ]);
  });

  it('nimmt Geräte-Einstellungen (z. B. Datei-Griff, letzte Sicherung) NICHT mit', async () => {
    await setMeta(database, 'lastBackupAt', FIXED.toISOString());
    await database.schnappschuesse.add({
      zeit: '',
      anlass: 'TEST',
      appVersion: '',
      zusammenfassung: '',
      inhalt: { app: 'stoff-app', format: 2, appVersion: '', createdAt: '', data: {} },
    });
    const backup = await createBackup(database, FIXED);
    expect(Object.keys(backup.data)).toEqual([...DATA_TABLES]);
    expect(Object.keys(backup.data)).not.toContain('meta');
    expect(Object.keys(backup.data)).not.toContain('handles');
    expect(Object.keys(backup.data)).not.toContain('schnappschuesse');
  });

  it('funktioniert auch mit leerer App', async () => {
    const backup = await createBackup(database, FIXED);
    expect(backup.data.notes).toEqual([]);
  });

  it('benennt die Datei mit dem Tagesdatum', () => {
    expect(backupFileName(new Date(2027, 8, 15, 23, 59))).toBe('Stoff-App_Sicherung_2027-09-15.json');
    expect(backupFileName(new Date(2027, 0, 3, 0, 1))).toBe('Stoff-App_Sicherung_2027-01-03.json');
  });
});

describe('Sichern und wieder einspielen (Hin und zurück)', () => {
  it('bringt die Notiz unverändert zurück, auch Umlaute, Akzente, Zeilenumbrüche', async () => {
    const text = 'TEST rosé, tanne, mokka\nGrößen: 24" und 32"\n„Anführung“ ß é ü 🧵';
    await saveNote(database, text, FIXED);
    const file = serializeBackup(await createBackup(database, FIXED));

    // "Neustart": alles weg, dann Sicherung einspielen.
    await database.notes.clear();
    expect(await loadNote(database)).toBeUndefined();

    await importBackupText(database, file);
    const note = await loadNote(database);
    expect(note?.text).toBe(text);
    expect(note?.updatedAt).toBe(FIXED.toISOString());
  });

  it('ERSETZT den aktuellen Stand, statt zu mischen', async () => {
    await saveNote(database, 'alter Stand', FIXED);
    const file = serializeBackup(await createBackup(database, FIXED));

    await saveNote(database, 'neuer Stand, der überschrieben wird');
    await database.notes.put({ id: 'zusatz', text: 'gibt es in der Sicherung nicht', updatedAt: '' });

    await importBackupText(database, file);
    expect(await database.notes.toArray()).toEqual([
      { id: 'notiz', text: 'alter Stand', updatedAt: FIXED.toISOString() },
    ]);
  });

  it('lässt Geräte-Einstellungen beim Einspielen in Ruhe', async () => {
    const file = serializeBackup(await createBackup(database, FIXED));
    await setMeta(database, 'lastBackupAt', 'bleibt');
    await importBackupText(database, file);
    expect((await database.meta.get('lastBackupAt'))?.value).toBe('bleibt');
  });

  it('eine leere Sicherung leert die Notiz', async () => {
    const empty = serializeBackup(await createBackup(database, FIXED));
    await saveNote(database, 'wird gelöscht');
    await importBackupText(database, empty);
    expect(await loadNote(database)).toBeUndefined();
  });
});

describe('Falsche oder kaputte Dateien', () => {
  const expectBackupError = (text: string, part: string) => {
    expect(() => parseBackup(text)).toThrow(BackupError);
    expect(() => parseBackup(text)).toThrow(part);
  };

  it('lehnt Dateien ab, die kein JSON sind', () => {
    expectBackupError('das ist eine Excel-Datei', 'keine Sicherung');
  });

  it('lehnt JSON von anderen Programmen ab', () => {
    expectBackupError(JSON.stringify({ hello: 'world' }), 'keine Sicherung der Stoff-App');
    expectBackupError(JSON.stringify([1, 2, 3]), 'keine Sicherung der Stoff-App');
  });

  it('lehnt Sicherungen ohne gültige Formatnummer ab', () => {
    expectBackupError(JSON.stringify({ app: 'stoff-app', data: {} }), 'Formatnummer');
    expectBackupError(JSON.stringify({ app: 'stoff-app', format: '1', data: {} }), 'Formatnummer');
    expectBackupError(JSON.stringify({ app: 'stoff-app', format: 0, data: {} }), 'Formatnummer');
  });

  it('erklärt freundlich, wenn die Sicherung aus einer NEUEREN App-Version stammt', () => {
    expectBackupError(JSON.stringify({ app: 'stoff-app', format: BACKUP_FORMAT + 1, data: {} }), 'neueren App-Version');
  });

  it('lehnt beschädigte Datenbereiche ab', () => {
    expectBackupError(JSON.stringify({ app: 'stoff-app', format: 1, data: { notes: 'kaputt' } }), 'beschädigt');
    expectBackupError(JSON.stringify({ app: 'stoff-app', format: 1 }), 'keine Daten');
    expectBackupError(JSON.stringify({ app: 'stoff-app', format: 2, data: { kollektionen: ['kaputt'] } }), 'beschädigt');
  });

  it('eine abgelehnte Datei verändert nichts in der App', async () => {
    await saveNote(database, 'bleibt erhalten', FIXED);
    await expect(importBackupText(database, '{kaputt')).rejects.toThrow(BackupError);
    expect((await loadNote(database))?.text).toBe('bleibt erhalten');
  });

  it('eine fehlende Tabelle in der Sicherung zählt als leer', async () => {
    await saveNote(database, 'weg damit');
    await importBackupText(database, JSON.stringify({ app: 'stoff-app', format: 1, data: {} }));
    expect(await database.notes.count()).toBe(0);
  });
});

describe('Umbau alter Sicherungen (für spätere Versionen)', () => {
  const old = (format: number, data: Record<string, unknown[]>) =>
    JSON.stringify({ app: 'stoff-app', format, appVersion: '0.0.1', createdAt: FIXED.toISOString(), data });

  it('lässt eine Sicherung im aktuellen Format unverändert', () => {
    const backup = parseBackup(old(BACKUP_FORMAT, { notes: [] }));
    expect(backup.format).toBe(BACKUP_FORMAT);
    expect(backup.data).toEqual({ notes: [] });
  });

  it('baut Schritt für Schritt um: Format 1 → 2 → 3', () => {
    const migrations: Record<number, Migration> = {
      1: (b) => ({ ...b, format: 2, data: { ...b.data, kollektionen: [] } }),
      2: (b) => ({
        ...b,
        format: 3,
        data: { ...b.data, notes: (b.data.notes as { text: string }[]).map((n) => ({ ...n, text: n.text.toUpperCase() })) },
      }),
    };
    const result: BackupFile = parseBackup(old(1, { notes: [{ id: 'notiz', text: 'tanne', updatedAt: '' }] }), migrations, 3);
    expect(result.format).toBe(3);
    expect(result.data.kollektionen).toEqual([]);
    expect(result.data.notes).toEqual([{ id: 'notiz', text: 'TANNE', updatedAt: '' }]);
  });

  it('meldet, wenn eine Umbauregel fehlt', () => {
    expect(() => parseBackup(old(1, {}), {}, 2)).toThrow('fehlt eine Umbauregel');
  });

  it('meldet eine Umbauregel, die die Formatnummer falsch setzt', () => {
    expect(() => parseBackup(old(1, {}), { 1: (b) => ({ ...b, format: 5 }) }, 2)).toThrow('fehlerhaft');
  });

  it('spielt nur Sicherungen im aktuellen Format ein', async () => {
    const stale = { ...(await createBackup(database, FIXED)), format: BACKUP_FORMAT + 1 };
    await expect(restoreBackup(database, stale)).rejects.toThrow(BackupError);
  });
});
