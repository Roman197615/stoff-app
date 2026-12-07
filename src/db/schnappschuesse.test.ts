import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createBackup } from '../backup/format';
import { AppDB, isDataChange, MAX_SCHNAPPSCHUESSE } from './db';
import { kollektionAnlegen, LEERE_KOLLEKTION } from './kollektionen';
import { einspielenMitSchnappschuss, schnappschuesseListe, schnappschussMachen, schnappschussZurueckholen } from './schnappschuesse';

let counter = 0;
let database: AppDB;

beforeEach(async () => {
  database = new AppDB(`snap-${++counter}`);
  await database.open();
});

afterEach(async () => {
  await database.delete();
});

const nummern = async () => (await database.kollektionen.toArray()).map((k) => k.nummer).sort();

describe('Schnappschüsse', () => {
  it('Einspielen merkt sich vorher den jetzigen Stand, der sich zurückholen lässt', async () => {
    const leer = await createBackup(database);
    await kollektionAnlegen(database, { ...LEERE_KOLLEKTION, nummer: '99' });

    await einspielenMitSchnappschuss(database, leer);
    expect(await nummern()).toEqual([]);

    const [snap] = await schnappschuesseListe(database);
    expect(snap.anlass).toBe('Vor dem Einspielen einer Sicherung');
    expect(snap.zusammenfassung).toBe('1 Kollektion');

    await schnappschussZurueckholen(database, snap.id!);
    expect(await nummern()).toEqual(['99']);
  });

  it('Zurückholen ist selbst wieder rückgängig zu machen', async () => {
    await kollektionAnlegen(database, { ...LEERE_KOLLEKTION, nummer: '98' });
    const id = await schnappschussMachen(database, 'TEST');
    await kollektionAnlegen(database, { ...LEERE_KOLLEKTION, nummer: '97' });

    await schnappschussZurueckholen(database, id);
    expect(await nummern()).toEqual(['98']);

    const [juengster] = await schnappschuesseListe(database);
    expect(juengster.anlass).toContain('Vor dem Zurückholen');
    await schnappschussZurueckholen(database, juengster.id!);
    expect(await nummern()).toEqual(['97', '98']);
  });

  it('behält nur die letzten 10, jüngster zuerst', async () => {
    for (let i = 1; i <= 13; i++) await schnappschussMachen(database, `TEST ${i}`);
    const liste = await schnappschuesseListe(database);
    expect(liste).toHaveLength(MAX_SCHNAPPSCHUESSE);
    expect(liste[0].anlass).toBe('TEST 13');
    expect(liste[9].anlass).toBe('TEST 4');
  });

  it('Schnappschüsse kommen nicht in die Sicherungsdatei', async () => {
    await schnappschussMachen(database, 'TEST');
    const backup = await createBackup(database);
    expect(backup.data.schnappschuesse).toBeUndefined();
  });
});

describe('Automatische Sicherungsdatei: welche Änderungen zählen', () => {
  it('Nutzerdaten ja, Geräte-Einstellungen und Schnappschüsse nein', () => {
    expect(isDataChange({ 'idb://stoff-app/kollektionen/': 1 })).toBe(true);
    expect(isDataChange({ 'idb://stoff-app/notes/id': 1 })).toBe(true);
    expect(isDataChange({ 'idb://stoff-app/meta/': 1 })).toBe(false);
    expect(isDataChange({ 'idb://stoff-app/schnappschuesse/': 1 })).toBe(false);
    expect(isDataChange({ 'idb://andere-app/kollektionen/': 1 })).toBe(false);
    expect(isDataChange({ 'idb://stoff-app/meta/': 1, 'idb://stoff-app/lieferanten/': 1 })).toBe(true);
  });
});
