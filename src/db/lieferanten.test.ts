import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppDB } from './db';
import { EingabeFehler, newId } from './eingabe';
import {
  aufschlagProzent,
  LEERER_LIEFERANT,
  lieferantenListe,
  lieferantLoeschen,
  lieferantSpeichern,
  stufenText,
} from './lieferanten';

let counter = 0;
let database: AppDB;

beforeEach(async () => {
  database = new AppDB(`lief-${++counter}`);
  await database.open();
});

afterEach(async () => {
  await database.delete();
});

describe('Aufschlagstufen', () => {
  // Beispiel aus dem Bauplan: ab 100 m, bis 300 m +30 %, ab 300 m kein Aufschlag.
  const beispiel = { hauptlieferant: false, aufschlagstufen: [{ unterMeter: 300, prozent: 30 }] };

  it('240 m kosten +30 %, 300 m keinen Aufschlag', () => {
    expect(aufschlagProzent(beispiel, 240)).toBe(30);
    expect(aufschlagProzent(beispiel, 299.9)).toBe(30);
    expect(aufschlagProzent(beispiel, 300)).toBe(0);
    expect(aufschlagProzent(beispiel, 1000)).toBe(0);
  });

  it('mehrere Stufen: es gilt die nächsthöhere Grenze', () => {
    const l = { hauptlieferant: false, aufschlagstufen: [{ unterMeter: 300, prozent: 30 }, { unterMeter: 150, prozent: 50 }] };
    expect(aufschlagProzent(l, 100)).toBe(50);
    expect(aufschlagProzent(l, 150)).toBe(30);
    expect(aufschlagProzent(l, 200)).toBe(30);
    expect(aufschlagProzent(l, 300)).toBe(0);
  });

  it('beim Hauptlieferanten nie Aufschlag', () => {
    expect(aufschlagProzent({ ...beispiel, hauptlieferant: true }, 50)).toBe(0);
  });

  it('beschreibt die Stufen in einem Satz', () => {
    expect(stufenText(beispiel)).toBe('unter 300 m +30 % · ab 300 m ohne Aufschlag');
    expect(stufenText({ hauptlieferant: false, aufschlagstufen: [] })).toBe('ohne Aufschlag');
    expect(stufenText({ ...beispiel, hauptlieferant: true })).toBe('Hauptlieferant, ohne Aufschlag');
    expect(
      stufenText({ hauptlieferant: false, aufschlagstufen: [{ unterMeter: 300, prozent: 30 }, { unterMeter: 150, prozent: 12.5 }] }),
    ).toBe('unter 150 m +12,5 % · unter 300 m +30 % · ab 300 m ohne Aufschlag');
  });
});

describe('Lieferant speichern', () => {
  it('legt einen Lieferanten mit Mindestmenge und Stufen an, Stufen sortiert', async () => {
    const l = await lieferantSpeichern(database, {
      ...LEERER_LIEFERANT,
      name: ' TEST-Weberei ',
      mindestmenge: 100,
      mindestmengeGilt: 'rolle',
      aufschlagstufen: [
        { unterMeter: 300, prozent: 30 },
        { unterMeter: 150, prozent: 50 },
      ],
    });
    expect(l.name).toBe('TEST-Weberei');
    const gespeichert = await database.lieferanten.get(l.id);
    expect(gespeichert?.mindestmenge).toBe(100);
    expect(gespeichert?.aufschlagstufen).toEqual([
      { unterMeter: 150, prozent: 50 },
      { unterMeter: 300, prozent: 30 },
    ]);
  });

  it('ändert einen bestehenden Lieferanten, statt einen neuen anzulegen', async () => {
    const l = await lieferantSpeichern(database, { ...LEERER_LIEFERANT, name: 'TEST A' });
    await lieferantSpeichern(database, { ...l, name: 'TEST B', hauptlieferant: true }, l.id);
    const alle = await lieferantenListe(database);
    expect(alle).toHaveLength(1);
    expect(alle[0]).toMatchObject({ id: l.id, name: 'TEST B', hauptlieferant: true });
  });

  it('prüft Name, Mindestmenge und Stufen', async () => {
    await expect(lieferantSpeichern(database, { ...LEERER_LIEFERANT, name: ' ' })).rejects.toThrow(EingabeFehler);
    await expect(lieferantSpeichern(database, { ...LEERER_LIEFERANT, name: 'TEST', mindestmenge: -5 })).rejects.toThrow('Mindestmenge');
    await expect(
      lieferantSpeichern(database, { ...LEERER_LIEFERANT, name: 'TEST', aufschlagstufen: [{ unterMeter: 0, prozent: 30 }] }),
    ).rejects.toThrow('Meterzahl');
    await expect(
      lieferantSpeichern(database, { ...LEERER_LIEFERANT, name: 'TEST', aufschlagstufen: [{ unterMeter: 300, prozent: NaN }] }),
    ).rejects.toThrow('Prozent');
    await expect(
      lieferantSpeichern(database, {
        ...LEERER_LIEFERANT,
        name: 'TEST',
        aufschlagstufen: [
          { unterMeter: 300, prozent: 30 },
          { unterMeter: 300, prozent: 20 },
        ],
      }),
    ).rejects.toThrow('zweimal');
    expect(await database.lieferanten.count()).toBe(0);
  });

  it('denselben Namen gibt es nur einmal (Groß/Klein egal)', async () => {
    await lieferantSpeichern(database, { ...LEERER_LIEFERANT, name: 'TEST-Weberei' });
    await expect(lieferantSpeichern(database, { ...LEERER_LIEFERANT, name: 'test-weberei' })).rejects.toThrow('gibt es schon');
  });

  it('Hauptlieferant steht oben in der Liste', async () => {
    await lieferantSpeichern(database, { ...LEERER_LIEFERANT, name: 'TEST A' });
    await lieferantSpeichern(database, { ...LEERER_LIEFERANT, name: 'TEST Z', hauptlieferant: true });
    expect((await lieferantenListe(database)).map((l) => l.name)).toEqual(['TEST Z', 'TEST A']);
  });
});

describe('Lieferant löschen', () => {
  it('geht nur, solange kein Stoff ihn benutzt', async () => {
    const l = await lieferantSpeichern(database, { ...LEERER_LIEFERANT, name: 'TEST' });
    await database.stoffe.add({ id: newId(), kollektionId: 'k', kuerzel: 'TS', name: 'TEST Stoff', lieferantId: l.id, meterpreis: null, anmerkung: '' });
    await expect(lieferantLoeschen(database, l.id)).rejects.toThrow('noch 1× benutzt');
    await database.stoffe.clear();
    await lieferantLoeschen(database, l.id);
    expect(await database.lieferanten.count()).toBe(0);
  });
});
