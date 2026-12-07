import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppDB, DATA_TABLES } from '../db/db';
import { loadNote } from '../db/notes';
import { kollektionAnlegen, LEERE_KOLLEKTION } from '../db/kollektionen';
import { BACKUP_FORMAT, createBackup, importBackupText, parseBackup, serializeBackup } from './format';

/** Eine echte Sicherungsdatei, wie sie die App in Etappe 0 (Format 1) geschrieben hat. */
// "?raw" liefert den Dateiinhalt als Text, genau wie beim Einlesen in der App.
import ETAPPE0 from './fixtures/etappe0-format1.json?raw';

let counter = 0;
let database: AppDB;

beforeEach(async () => {
  database = new AppDB(`etappe0-${++counter}`);
  await database.open();
});

afterEach(async () => {
  await database.delete();
});

describe('Sicherung aus Etappe 0 (Format 1)', () => {
  it('wird auf das aktuelle Format umgebaut: Notiz bleibt, neue Bereiche sind leer', () => {
    const backup = parseBackup(ETAPPE0);
    expect(backup.format).toBe(BACKUP_FORMAT);
    expect(backup.createdAt).toBe('2026-12-07T21:24:02.689Z');
    expect(backup.data.notes).toEqual([
      { id: 'notiz', text: 'test\ntest 2\ntest vor Umzug\n', updatedAt: '2026-12-07T21:23:04.926Z' },
    ]);
    for (const name of DATA_TABLES) {
      expect(Array.isArray(backup.data[name]), name).toBe(true);
    }
    expect(backup.data.kollektionen).toEqual([]);
  });

  it('lässt sich einspielen und ersetzt den jetzigen Stand', async () => {
    await kollektionAnlegen(database, { ...LEERE_KOLLEKTION, nummer: 'TEST 1' });
    await importBackupText(database, ETAPPE0);

    expect((await loadNote(database))?.text).toBe('test\ntest 2\ntest vor Umzug\n');
    expect(await database.kollektionen.count()).toBe(0);
  });

  it('nach dem Einspielen ergibt Sichern eine Datei im neuen Format, die sich wieder einspielen lässt', async () => {
    await importBackupText(database, ETAPPE0);
    const neu = serializeBackup(await createBackup(database));
    expect(JSON.parse(neu).format).toBe(BACKUP_FORMAT);
    await database.notes.clear();
    await importBackupText(database, neu);
    expect((await loadNote(database))?.text).toBe('test\ntest 2\ntest vor Umzug\n');
  });
});
