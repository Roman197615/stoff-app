import type { AppDB } from './db';
import { EingabeFehler, newId, vergleichsName } from './eingabe';
import type { Marke } from './modell';

export type MarkeEingabe = Pick<Marke, 'name' | 'kurzname' | 'notiz'>;

export const LEERE_MARKE: MarkeEingabe = { name: '', kurzname: '', notiz: '' };

/** Alle Marken in ihrer Reihenfolge. */
export async function markenListe(database: AppDB): Promise<Marke[]> {
  const alle = await database.marken.toArray();
  return alle.sort((a, b) => a.reihenfolge - b.reihenfolge || a.name.localeCompare(b.name, 'de'));
}

/** Legt eine Marke an (ohne id) oder ändert sie (mit id). */
export async function markeSpeichern(database: AppDB, e: MarkeEingabe, id?: string, istTest = false): Promise<Marke> {
  return database.transaction('rw', database.marken, async () => {
    const name = e.name.trim();
    if (!name) throw new EingabeFehler('Bitte einen Namen eintragen.');
    const alle = await database.marken.toArray();
    if (alle.some((m) => m.id !== id && vergleichsName(m.name) === vergleichsName(name))) {
      throw new EingabeFehler(`Die Marke „${name}“ gibt es schon.`);
    }
    const alt = id ? alle.find((m) => m.id === id) : undefined;
    if (id && !alt) throw new EingabeFehler('Diese Marke gibt es nicht mehr.');
    const marke: Marke = {
      id: alt?.id ?? newId(),
      name,
      kurzname: e.kurzname.trim(),
      notiz: e.notiz.trim(),
      reihenfolge: alt?.reihenfolge ?? Math.max(0, ...alle.map((m) => m.reihenfolge)) + 1,
      istTest: alt?.istTest ?? istTest,
    };
    await database.marken.put(marke);
    return marke;
  });
}

/** Verschiebt eine Marke in der Reihenfolge eins nach oben (-1) oder unten (+1). */
export async function markeVerschieben(database: AppDB, id: string, richtung: -1 | 1): Promise<void> {
  await database.transaction('rw', database.marken, async () => {
    const liste = await markenListe(database);
    const i = liste.findIndex((m) => m.id === id);
    const j = i + richtung;
    if (i < 0 || j < 0 || j >= liste.length) return;
    [liste[i], liste[j]] = [liste[j], liste[i]];
    await database.marken.bulkPut(liste.map((m, n) => ({ ...m, reihenfolge: n + 1 })));
  });
}

/** Wie oft wird die Marke irgendwo benutzt (Farbgruppen, Zutaten, Modelle)? */
export async function markeVerwendungen(database: AppDB, id: string): Promise<number> {
  const [g, z, m] = await Promise.all([
    database.farbgruppen.where('markeIds').equals(id).count(),
    database.zutaten.where('markeIds').equals(id).count(),
    database.modelle.where('markeId').equals(id).count(),
  ]);
  return g + z + m;
}

/** Löscht eine Marke, aber nur, wenn sie nirgends mehr benutzt wird. */
export async function markeLoeschen(database: AppDB, id: string): Promise<void> {
  const n = await markeVerwendungen(database, id);
  if (n > 0) {
    throw new EingabeFehler(`Diese Marke wird noch ${n}× benutzt. Bitte dort zuerst eine andere Marke wählen.`);
  }
  await database.marken.delete(id);
}
