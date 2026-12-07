import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppDB } from './db';
import { EingabeFehler, newId } from './eingabe';
import {
  kollektionAendern,
  kollektionAnlegen,
  kollektionenListe,
  kollektionLoeschen,
  kollektionTitel,
  kollektionVerlauf,
  LEERE_KOLLEKTION,
  zeigtTestStreifen,
} from './kollektionen';
import { beispieldatenAnlegen } from './testdaten';

let counter = 0;
let database: AppDB;
const T1 = new Date('2027-09-15T10:00:00.000Z');
const T2 = new Date('2027-09-16T10:00:00.000Z');

beforeEach(async () => {
  database = new AppDB(`koll-${++counter}`);
  await database.open();
});

afterEach(async () => {
  await database.delete();
});

const neu = (nummer: string, bezeichnung = '') => ({ ...LEERE_KOLLEKTION, nummer, bezeichnung });

describe('Kollektion anlegen', () => {
  it('legt eine Kollektion an und schreibt den Verlauf', async () => {
    const k = await kollektionAnlegen(database, neu(' 99 ', 'TEST HW'), T1);
    expect(k.nummer).toBe('99');
    expect(kollektionTitel(k)).toBe('99 · TEST HW');
    expect(k.angelegtAm).toBe(T1.toISOString());
    expect(await database.kollektionen.count()).toBe(1);
    const verlauf = await kollektionVerlauf(database, k.id);
    expect(verlauf.map((v) => v.text)).toEqual(['Angelegt: 99 · TEST HW']);
  });

  it('braucht eine Nummer', async () => {
    await expect(kollektionAnlegen(database, neu('  '))).rejects.toThrow(EingabeFehler);
    expect(await database.kollektionen.count()).toBe(0);
  });

  it('dieselbe Nummer gibt es nur einmal', async () => {
    await kollektionAnlegen(database, neu('98'));
    await expect(kollektionAnlegen(database, neu('98'))).rejects.toThrow('Es gibt schon eine Kollektion 98');
  });

  it('sortiert die neueste Nummer nach oben (auch 10 vor 9)', async () => {
    for (const n of ['9', '27', '10', '18']) await kollektionAnlegen(database, neu(n));
    expect((await kollektionenListe(database)).map((k) => k.nummer)).toEqual(['27', '18', '10', '9']);
  });
});

describe('Kollektion ändern und umbenennen', () => {
  it('benennt um und merkt sich alt → neu im Verlauf', async () => {
    const k = await kollektionAnlegen(database, neu('97', 'TEST alt'), T1);
    const g = await kollektionAendern(database, k.id, { ...k, nummer: '96', bezeichnung: 'TEST neu' }, T2);

    expect(g.id).toBe(k.id);
    expect(kollektionTitel(g)).toBe('96 · TEST neu');
    expect(g.geaendertAm).toBe(T2.toISOString());
    expect(g.angelegtAm).toBe(T1.toISOString());
    const verlauf = await kollektionVerlauf(database, k.id);
    expect(verlauf[0].text).toBe('Nummer 97 → 96 · Bezeichnung „TEST alt“ → „TEST neu“');
    expect(verlauf).toHaveLength(2);
  });

  it('ohne echte Änderung kein Verlaufseintrag', async () => {
    const k = await kollektionAnlegen(database, neu('97'));
    await kollektionAendern(database, k.id, { ...k });
    expect(await kollektionVerlauf(database, k.id)).toHaveLength(1);
  });

  it('auch eine abgeschlossene Kollektion bleibt änderbar (Regel 7)', async () => {
    const k = await kollektionAnlegen(database, neu('95'));
    const zu = await kollektionAendern(database, k.id, { ...k, status: 'abgeschlossen' });
    const wieder = await kollektionAendern(database, k.id, { ...zu, bezeichnung: 'TEST später geändert' });
    expect(wieder.status).toBe('abgeschlossen');
    expect(wieder.bezeichnung).toBe('TEST später geändert');
  });

  it('kann nicht ihre eigene Vorgängerin sein', async () => {
    const k = await kollektionAnlegen(database, neu('94'));
    await expect(kollektionAendern(database, k.id, { ...k, vorgaengerId: k.id })).rejects.toThrow('eigene Vorgängerin');
  });

  it('umbenennen auf eine schon vergebene Nummer geht nicht', async () => {
    await kollektionAnlegen(database, neu('93'));
    const b = await kollektionAnlegen(database, neu('92'));
    await expect(kollektionAendern(database, b.id, { ...b, nummer: '93' })).rejects.toThrow(EingabeFehler);
  });
});

describe('Kollektion löschen', () => {
  it('löscht alles, was an ihr hängt, und nur das', async () => {
    const a = await kollektionAnlegen(database, neu('91'));
    const b = await kollektionAnlegen(database, { ...neu('90'), vorgaengerId: a.id });
    await database.farben.bulkAdd([
      { id: newId(), kollektionId: a.id, name: 'TEST tanne', notiz: '' },
      { id: newId(), kollektionId: b.id, name: 'TEST mokka', notiz: '' },
    ]);

    await kollektionLoeschen(database, a.id);

    expect((await database.kollektionen.toArray()).map((k) => k.nummer)).toEqual(['90']);
    expect((await database.farben.toArray()).map((f) => f.name)).toEqual(['TEST mokka']);
    expect(await database.verlauf.where('kollektionId').equals(a.id).count()).toBe(0);
    expect((await database.kollektionen.get(b.id))?.vorgaengerId).toBeNull();
  });

  it('macht vorher einen Schnappschuss', async () => {
    const a = await kollektionAnlegen(database, neu('89', 'TEST'));
    await kollektionLoeschen(database, a.id);
    const [snap] = await database.schnappschuesse.toArray();
    expect(snap.anlass).toBe('Vor dem Löschen der Kollektion 89 · TEST');
    expect(snap.inhalt.data.kollektionen).toHaveLength(1);
  });
});

describe('TEST-Streifen und Beispieldaten', () => {
  it('Streifen, solange keine oder eine Testkollektion offen ist', async () => {
    const k = await kollektionAnlegen(database, neu('88'));
    expect(zeigtTestStreifen(null)).toBe(true);
    expect(zeigtTestStreifen(k)).toBe(LEERE_KOLLEKTION.istTest);
    expect(zeigtTestStreifen({ ...k, istTest: false })).toBe(false);
  });

  it('legt TEST-Kollektion 99, zwei TEST-Linien und einen TEST-Lieferanten an, und nur einmal', async () => {
    const k = await beispieldatenAnlegen(database);
    const k2 = await beispieldatenAnlegen(database);
    expect(k2.id).toBe(k.id);
    expect(k.istTest).toBe(true);
    expect(kollektionTitel(k)).toBe('99 · TEST-Kollektion 99');
    expect(await database.kollektionen.count()).toBe(1);
    expect((await database.marken.toArray()).every((m) => m.istTest && m.name.startsWith('TEST'))).toBe(true);
    expect(await database.marken.count()).toBe(2);
    const [l] = await database.lieferanten.toArray();
    expect(l.name).toBe('TEST-Weberei');
    expect(l.aufschlagstufen).toEqual([{ unterMeter: 300, prozent: 30 }]);
  });
});
