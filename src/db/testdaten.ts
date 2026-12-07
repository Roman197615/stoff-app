import type { AppDB } from './db';
import { kollektionAnlegen } from './kollektionen';
import { lieferantSpeichern } from './lieferanten';
import { markeSpeichern } from './marken';
import type { Kollektion } from './modell';

/**
 * Eingebaute Beispieldaten zum Ausprobieren. Alles trägt "TEST" im Namen.
 * Legt nur an, was noch fehlt, und gibt die TEST-Kollektion 99 zurück.
 */
export async function beispieldatenAnlegen(database: AppDB, now: Date = new Date()): Promise<Kollektion> {
  const marken = await database.marken.toArray();
  for (const [name, kurzname] of [
    ['TEST-Linie A', 'A'],
    ['TEST-Linie B', 'B'],
  ]) {
    if (!marken.some((m) => m.name === name)) {
      await markeSpeichern(database, { name, kurzname, notiz: '' }, undefined, true);
    }
  }

  const lieferanten = await database.lieferanten.toArray();
  if (!lieferanten.some((l) => l.name === 'TEST-Weberei')) {
    await lieferantSpeichern(
      database,
      {
        name: 'TEST-Weberei',
        hauptlieferant: false,
        mindestmenge: 100,
        mindestmengeGilt: 'rolle',
        aufschlagstufen: [{ unterMeter: 300, prozent: 30 }],
        kontakt: '',
        notiz: 'Beispiel: ab 100 m, bis 300 m +30 %, ab 300 m kein Aufschlag',
      },
      undefined,
      true,
    );
  }

  const vorhanden = (await database.kollektionen.toArray()).find((k) => k.nummer === '99');
  if (vorhanden) return vorhanden;
  return kollektionAnlegen(
    database,
    { nummer: '99', bezeichnung: 'TEST-Kollektion 99', vorgaengerId: null, status: 'aktiv', istTest: true, notiz: '' },
    now,
  );
}
