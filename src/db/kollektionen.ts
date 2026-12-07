import { KOLLEKTION_TABLES, type AppDB } from './db';
import { EingabeFehler, newId, vergleichsName } from './eingabe';
import type { Kollektion, KollektionStatus, VerlaufEintrag } from './modell';
import { schnappschussMachen } from './schnappschuesse';

export type KollektionEingabe = Pick<Kollektion, 'nummer' | 'bezeichnung' | 'vorgaengerId' | 'status' | 'istTest' | 'notiz'>;

export const LEERE_KOLLEKTION: KollektionEingabe = {
  nummer: '',
  bezeichnung: '',
  vorgaengerId: null,
  status: 'aktiv',
  istTest: true,
  notiz: '',
};

const STATUS_TEXT: Record<KollektionStatus, string> = { aktiv: 'aktiv', abgeschlossen: 'abgeschlossen' };

/** "27 · HW 2027/28", oder nur das, was da ist. */
export function kollektionTitel(k: Pick<Kollektion, 'nummer' | 'bezeichnung'> | null | undefined): string {
  if (!k) return '';
  return [k.nummer.trim(), k.bezeichnung.trim()].filter(Boolean).join(' · ');
}

/** Oranger Streifen: keine Kollektion offen, oder eine Testkollektion. */
export function zeigtTestStreifen(offen: Kollektion | null | undefined): boolean {
  return !offen || offen.istTest;
}

/** Alle Kollektionen, neueste Nummer zuerst (27 vor 18, 27 vor 9). */
export async function kollektionenListe(database: AppDB): Promise<Kollektion[]> {
  const alle = await database.kollektionen.toArray();
  return alle.sort((a, b) => b.nummer.localeCompare(a.nummer, 'de', { numeric: true }) || a.angelegtAm.localeCompare(b.angelegtAm));
}

async function pruefen(database: AppDB, e: KollektionEingabe, eigeneId: string | null): Promise<KollektionEingabe> {
  const sauber: KollektionEingabe = {
    ...e,
    nummer: e.nummer.trim(),
    bezeichnung: e.bezeichnung.trim(),
    notiz: e.notiz.trim(),
    vorgaengerId: e.vorgaengerId || null,
  };
  if (!sauber.nummer) throw new EingabeFehler('Bitte eine Nummer eintragen (z. B. 27).');
  if (eigeneId && sauber.vorgaengerId === eigeneId) {
    throw new EingabeFehler('Eine Kollektion kann nicht ihre eigene Vorgängerin sein.');
  }
  if (sauber.vorgaengerId && !(await database.kollektionen.get(sauber.vorgaengerId))) {
    sauber.vorgaengerId = null;
  }
  const gleich = (await database.kollektionen.toArray()).find(
    (k) => k.id !== eigeneId && vergleichsName(k.nummer) === vergleichsName(sauber.nummer),
  );
  if (gleich) throw new EingabeFehler(`Es gibt schon eine Kollektion ${kollektionTitel(gleich)}.`);
  return sauber;
}

async function verlaufSchreiben(database: AppDB, kollektionId: string, text: string, now: Date): Promise<void> {
  const eintrag: VerlaufEintrag = { id: newId(), kollektionId, zeit: now.toISOString(), text };
  await database.verlauf.add(eintrag);
}

export async function kollektionAnlegen(database: AppDB, e: KollektionEingabe, now: Date = new Date()): Promise<Kollektion> {
  return database.transaction('rw', database.kollektionen, database.verlauf, async () => {
    const sauber = await pruefen(database, e, null);
    const k: Kollektion = { id: newId(), ...sauber, angelegtAm: now.toISOString(), geaendertAm: now.toISOString() };
    await database.kollektionen.add(k);
    await verlaufSchreiben(database, k.id, `Angelegt: ${kollektionTitel(k)}`, now);
    return k;
  });
}

/** Ändert eine Kollektion (auch umbenennen). Jede Änderung landet im Verlauf. */
export async function kollektionAendern(
  database: AppDB,
  id: string,
  e: KollektionEingabe,
  now: Date = new Date(),
): Promise<Kollektion> {
  return database.transaction('rw', database.kollektionen, database.verlauf, async () => {
    const alt = await database.kollektionen.get(id);
    if (!alt) throw new EingabeFehler('Diese Kollektion gibt es nicht mehr.');
    const sauber = await pruefen(database, e, id);
    const neu: Kollektion = { ...alt, ...sauber, geaendertAm: now.toISOString() };

    const aenderungen: string[] = [];
    if (alt.nummer !== neu.nummer) aenderungen.push(`Nummer ${alt.nummer} → ${neu.nummer}`);
    if (alt.bezeichnung !== neu.bezeichnung) {
      aenderungen.push(`Bezeichnung „${alt.bezeichnung || '–'}“ → „${neu.bezeichnung || '–'}“`);
    }
    if (alt.status !== neu.status) aenderungen.push(`Status ${STATUS_TEXT[neu.status]}`);
    if (alt.istTest !== neu.istTest) aenderungen.push(neu.istTest ? 'als Testkollektion markiert' : 'keine Testkollektion mehr');
    if ((alt.vorgaengerId ?? null) !== neu.vorgaengerId) aenderungen.push('Vorgängerin geändert');
    if (alt.notiz !== neu.notiz) aenderungen.push('Notiz geändert');
    if (aenderungen.length === 0) return alt;

    await database.kollektionen.put(neu);
    await verlaufSchreiben(database, id, aenderungen.join(' · '), now);
    return neu;
  });
}

/** Änderungsverlauf einer Kollektion, jüngster Eintrag zuerst. */
export async function kollektionVerlauf(database: AppDB, kollektionId: string): Promise<VerlaufEintrag[]> {
  const eintraege = await database.verlauf.where('kollektionId').equals(kollektionId).toArray();
  return eintraege.sort((a, b) => b.zeit.localeCompare(a.zeit));
}

/**
 * Löscht eine Kollektion mit allem, was an ihr hängt (Farben, Stoffe, …).
 * Vorher wird automatisch ein Schnappschuss gemacht, damit es rückgängig geht.
 */
export async function kollektionLoeschen(database: AppDB, id: string, now: Date = new Date()): Promise<void> {
  const k = await database.kollektionen.get(id);
  if (!k) return;
  await schnappschussMachen(database, `Vor dem Löschen der Kollektion ${kollektionTitel(k)}`, now);
  const tables = [database.kollektionen, ...KOLLEKTION_TABLES.map((t) => database.table(t))];
  await database.transaction('rw', tables, async () => {
    for (const name of KOLLEKTION_TABLES) {
      await database.table(name).where('kollektionId').equals(id).delete();
    }
    await database.kollektionen.where('id').equals(id).delete();
    // Nachfolgerinnen verlieren nur den Verweis.
    await database.kollektionen.toCollection().modify((n) => {
      if (n.vorgaengerId === id) n.vorgaengerId = null;
    });
  });
}
