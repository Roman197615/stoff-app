import type { AppDB } from './db';
import { EingabeFehler, formatZahl, newId, vergleichsName } from './eingabe';
import type { Aufschlagstufe, Lieferant, MindestmengeGilt } from './modell';

export type LieferantEingabe = Omit<Lieferant, 'id' | 'istTest'>;

export const LEERER_LIEFERANT: LieferantEingabe = {
  name: '',
  hauptlieferant: false,
  mindestmenge: null,
  mindestmengeGilt: 'offen',
  aufschlagstufen: [],
  kontakt: '',
  notiz: '',
};

export const MINDESTMENGE_GILT_TEXT: Record<MindestmengeGilt, string> = {
  offen: 'noch offen',
  rolle: 'pro Farbe (Rolle)',
  stoff: 'pro Stoff',
  bestellung: 'pro Gesamtbestellung',
};

export async function lieferantenListe(database: AppDB): Promise<Lieferant[]> {
  const alle = await database.lieferanten.toArray();
  return alle.sort(
    (a, b) => Number(b.hauptlieferant) - Number(a.hauptlieferant) || a.name.localeCompare(b.name, 'de'),
  );
}

/**
 * Wie viel Prozent Aufschlag gilt bei dieser Bestellmenge?
 * Es gilt die Stufe mit der kleinsten Grenze, die noch über der Menge liegt.
 * Beispiel Stufen [unter 150 m +50 %, unter 300 m +30 %]:
 *   100 m → 50 %, 200 m → 30 %, 300 m → 0 %.
 * Beim Hauptlieferanten immer 0 %.
 */
export function aufschlagProzent(l: Pick<Lieferant, 'hauptlieferant' | 'aufschlagstufen'>, meter: number): number {
  if (l.hauptlieferant) return 0;
  const passend = l.aufschlagstufen
    .filter((s) => meter < s.unterMeter)
    .sort((a, b) => a.unterMeter - b.unterMeter);
  return passend[0]?.prozent ?? 0;
}

/** Stufen als Satz: "unter 300 m +30 % · ab 300 m ohne Aufschlag". */
export function stufenText(l: Pick<Lieferant, 'hauptlieferant' | 'aufschlagstufen'>): string {
  if (l.hauptlieferant) return 'Hauptlieferant, ohne Aufschlag';
  if (l.aufschlagstufen.length === 0) return 'ohne Aufschlag';
  const stufen = [...l.aufschlagstufen].sort((a, b) => a.unterMeter - b.unterMeter);
  const teile = stufen.map((s) => `unter ${formatZahl(s.unterMeter)} m +${formatZahl(s.prozent)} %`);
  teile.push(`ab ${formatZahl(stufen[stufen.length - 1].unterMeter)} m ohne Aufschlag`);
  return teile.join(' · ');
}

function stufenPruefen(stufen: Aufschlagstufe[]): Aufschlagstufe[] {
  const sauber: Aufschlagstufe[] = [];
  for (const s of stufen) {
    if (!Number.isFinite(s.unterMeter) || s.unterMeter <= 0) {
      throw new EingabeFehler('Bei jeder Aufschlagstufe bitte eine Meterzahl über 0 eintragen.');
    }
    if (!Number.isFinite(s.prozent) || s.prozent < 0) {
      throw new EingabeFehler('Bei jeder Aufschlagstufe bitte einen Aufschlag in Prozent eintragen (0 oder mehr).');
    }
    if (sauber.some((x) => x.unterMeter === s.unterMeter)) {
      throw new EingabeFehler(`Die Grenze ${formatZahl(s.unterMeter)} m steht zweimal da.`);
    }
    sauber.push({ unterMeter: s.unterMeter, prozent: s.prozent });
  }
  return sauber.sort((a, b) => a.unterMeter - b.unterMeter);
}

/** Legt einen Lieferanten an (ohne id) oder ändert ihn (mit id). */
export async function lieferantSpeichern(
  database: AppDB,
  e: LieferantEingabe,
  id?: string,
  istTest = false,
): Promise<Lieferant> {
  return database.transaction('rw', database.lieferanten, async () => {
    const name = e.name.trim();
    if (!name) throw new EingabeFehler('Bitte einen Namen eintragen.');
    if (e.mindestmenge !== null && (!Number.isFinite(e.mindestmenge) || e.mindestmenge < 0)) {
      throw new EingabeFehler('Die Mindestmenge bitte als Zahl in Metern eintragen (oder leer lassen).');
    }
    const alle = await database.lieferanten.toArray();
    if (alle.some((l) => l.id !== id && vergleichsName(l.name) === vergleichsName(name))) {
      throw new EingabeFehler(`Den Lieferanten „${name}“ gibt es schon.`);
    }
    const alt = id ? alle.find((l) => l.id === id) : undefined;
    if (id && !alt) throw new EingabeFehler('Diesen Lieferanten gibt es nicht mehr.');
    const lieferant: Lieferant = {
      id: alt?.id ?? newId(),
      name,
      hauptlieferant: e.hauptlieferant,
      mindestmenge: e.mindestmenge,
      mindestmengeGilt: e.mindestmengeGilt,
      aufschlagstufen: stufenPruefen(e.aufschlagstufen),
      kontakt: e.kontakt.trim(),
      notiz: e.notiz.trim(),
      istTest: alt?.istTest ?? istTest,
    };
    await database.lieferanten.put(lieferant);
    return lieferant;
  });
}

/** Wie oft wird der Lieferant benutzt (Stoffe, Zutaten)? */
export async function lieferantVerwendungen(database: AppDB, id: string): Promise<number> {
  const [s, z] = await Promise.all([
    database.stoffe.where('lieferantId').equals(id).count(),
    database.zutaten.where('lieferantId').equals(id).count(),
  ]);
  return s + z;
}

export async function lieferantLoeschen(database: AppDB, id: string): Promise<void> {
  const n = await lieferantVerwendungen(database, id);
  if (n > 0) {
    throw new EingabeFehler(`Dieser Lieferant wird noch ${n}× benutzt. Bitte dort zuerst einen anderen wählen.`);
  }
  await database.lieferanten.delete(id);
}
