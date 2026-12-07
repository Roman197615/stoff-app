import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppDB } from './db';
import { newId } from './eingabe';
import { LEERE_MARKE, markeLoeschen, markenListe, markeSpeichern, markeVerschieben } from './marken';

let counter = 0;
let database: AppDB;

beforeEach(async () => {
  database = new AppDB(`marke-${++counter}`);
  await database.open();
});

afterEach(async () => {
  await database.delete();
});

const namen = async () => (await markenListe(database)).map((m) => m.name);

describe('Marken', () => {
  it('neue Marken kommen ans Ende, Reihenfolge lässt sich ändern', async () => {
    await markeSpeichern(database, { ...LEERE_MARKE, name: 'TEST A' });
    await markeSpeichern(database, { ...LEERE_MARKE, name: 'TEST B' });
    const c = await markeSpeichern(database, { ...LEERE_MARKE, name: 'TEST C' });
    expect(await namen()).toEqual(['TEST A', 'TEST B', 'TEST C']);

    await markeVerschieben(database, c.id, -1);
    expect(await namen()).toEqual(['TEST A', 'TEST C', 'TEST B']);
    await markeVerschieben(database, c.id, -1);
    await markeVerschieben(database, c.id, -1); // ganz oben: nichts passiert
    expect(await namen()).toEqual(['TEST C', 'TEST A', 'TEST B']);
  });

  it('umbenennen behält Kennung und Platz', async () => {
    const a = await markeSpeichern(database, { ...LEERE_MARKE, name: 'TEST A' });
    await markeSpeichern(database, { ...LEERE_MARKE, name: 'TEST B' });
    await markeSpeichern(database, { name: 'TEST A neu', kurzname: 'AN', notiz: '' }, a.id);
    expect(await namen()).toEqual(['TEST A neu', 'TEST B']);
    expect((await database.marken.get(a.id))?.kurzname).toBe('AN');
  });

  it('Name ist Pflicht und nur einmal vergeben', async () => {
    await expect(markeSpeichern(database, { ...LEERE_MARKE, name: '' })).rejects.toThrow('Namen');
    await markeSpeichern(database, { ...LEERE_MARKE, name: 'TEST A' });
    await expect(markeSpeichern(database, { ...LEERE_MARKE, name: ' test a ' })).rejects.toThrow('gibt es schon');
  });

  it('löschen geht nur, solange sie nirgends benutzt wird', async () => {
    const a = await markeSpeichern(database, { ...LEERE_MARKE, name: 'TEST A' });
    await database.modelle.add({
      id: newId(),
      kollektionId: 'k',
      nummer: '010',
      name: '',
      bezeichnung: 'TEST Kleid',
      markeId: a.id,
      gruppe: '',
      verbrauchHauptstoff: null,
      verbrauchBesatz: null,
    });
    await expect(markeLoeschen(database, a.id)).rejects.toThrow('noch 1× benutzt');
    await database.modelle.clear();
    await markeLoeschen(database, a.id);
    expect(await database.marken.count()).toBe(0);
  });
});
