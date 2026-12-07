import Dexie, { type EntityTable, type Transaction } from 'dexie';
import { APP_VERSION } from '../version';
import type {
  Farbe,
  Farbgruppe,
  Kollektion,
  Lieferant,
  Marke,
  Modell,
  Rolle,
  Stoff,
  Variante,
  VerlaufEintrag,
  Zutat,
  Zutatenfarbe,
} from './modell';
import { zusammenfassung } from './zusammenfassung';

/**
 * Der Speicher der App im Browser (IndexedDB, über Dexie).
 *
 * Zwei Arten von Tabellen:
 *  - DATEN-Tabellen (DATA_TABLES): die Inhalte der Nutzerin. Nur diese wandern in die
 *    Sicherungsdatei und werden beim Einspielen ersetzt.
 *  - GERÄTE-Tabellen (meta, handles, schnappschuesse): gehören zu diesem einen
 *    Browser, z. B. "wann zuletzt gesichert", welche Datei automatisch
 *    beschrieben wird, oder die Schnappschüsse. Die gehören nicht in die Sicherung.
 *
 * Neue Tabellen in späteren Etappen:
 *  1. hier als Feld + in einer NEUEN this.version(n+1).stores({...}) eintragen
 *     (alte Versionen nie löschen oder ändern, Dexie baut Schritt für Schritt um),
 *  2. im .upgrade() zuerst snapshotInUpgrade(...) mit den Daten-Tabellen der
 *     ALTEN Version aufrufen (Schnappschuss vor dem Umbau),
 *  3. falls es Nutzerdaten sind: in DATA_TABLES aufnehmen,
 *  4. BACKUP_FORMAT erhöhen und eine Umbauregel in backup/format.ts ergänzen.
 */

export interface Note {
  id: string;
  text: string;
  /** ISO-Zeitpunkt der letzten Änderung */
  updatedAt: string;
}

export interface MetaEntry {
  key: string;
  value: unknown;
}

export interface HandleEntry {
  key: string;
  handle: FileSystemFileHandle;
}

/** Inhalt eines Schnappschusses: genau so aufgebaut wie eine Sicherungsdatei. */
export interface SnapshotContent {
  app: 'stoff-app';
  format: number;
  appVersion: string;
  createdAt: string;
  data: Record<string, unknown[]>;
}

export interface Schnappschuss {
  /** fortlaufende Nummer, höher = jünger */
  id?: number;
  zeit: string;
  /** z. B. "Vor dem Einspielen einer Sicherung" */
  anlass: string;
  appVersion: string;
  /** z. B. "2 Kollektionen · 1 Lieferant" */
  zusammenfassung: string;
  inhalt: SnapshotContent;
}

export const DB_NAME = 'stoff-app';

/** Höchstens so viele Schnappschüsse bleiben im Browser. */
export const MAX_SCHNAPPSCHUESSE = 10;

export class AppDB extends Dexie {
  notes!: EntityTable<Note, 'id'>;
  meta!: EntityTable<MetaEntry, 'key'>;
  handles!: EntityTable<HandleEntry, 'key'>;

  kollektionen!: EntityTable<Kollektion, 'id'>;
  marken!: EntityTable<Marke, 'id'>;
  lieferanten!: EntityTable<Lieferant, 'id'>;
  farben!: EntityTable<Farbe, 'id'>;
  stoffe!: EntityTable<Stoff, 'id'>;
  farbgruppen!: EntityTable<Farbgruppe, 'id'>;
  rollen!: EntityTable<Rolle, 'id'>;
  zutaten!: EntityTable<Zutat, 'id'>;
  zutatenfarben!: EntityTable<Zutatenfarbe, 'id'>;
  modelle!: EntityTable<Modell, 'id'>;
  varianten!: EntityTable<Variante, 'id'>;
  verlauf!: EntityTable<VerlaufEintrag, 'id'>;
  schnappschuesse!: EntityTable<Schnappschuss, 'id'>;

  constructor(name: string = DB_NAME) {
    super(name);

    // Etappe 0 (Datenversion 1). NIE ändern.
    this.version(1).stores({
      notes: 'id',
      meta: 'key',
      handles: 'key',
    });

    // Etappe 1 (Datenversion 2): das ganze Datenmodell + Schnappschüsse.
    this.version(2)
      .stores({
        kollektionen: 'id',
        marken: 'id',
        lieferanten: 'id',
        farben: 'id, kollektionId',
        stoffe: 'id, kollektionId, lieferantId',
        farbgruppen: 'id, kollektionId, stoffId, *markeIds',
        rollen: 'id, kollektionId, stoffId, farbgruppeId, farbeId',
        zutaten: 'id, kollektionId, lieferantId, *markeIds',
        zutatenfarben: 'id, kollektionId, zutatId, farbeId, stoffId',
        modelle: 'id, kollektionId, markeId',
        varianten: 'id, kollektionId, modellId, hauptRolleId, besatzRolleId',
        verlauf: 'id, kollektionId, zeit',
        schnappschuesse: '++id, zeit',
      })
      .upgrade((tx) => snapshotInUpgrade(tx, ['notes'], 1, 'Vor dem Umbau auf Datenversion 2'));
  }
}

/**
 * Macht WÄHREND eines Datenbank-Umbaus einen Schnappschuss des alten Stands.
 * Läuft in derselben Transaktion wie der Umbau: Klappt der Umbau nicht, bleibt
 * alles wie vorher. Leere Daten brauchen keinen Schnappschuss.
 *
 * @param oldTables Daten-Tabellen der ALTEN Version
 * @param oldFormat Sicherungsformat, das zu der alten Version gehört
 */
export async function snapshotInUpgrade(
  tx: Transaction,
  oldTables: string[],
  oldFormat: number,
  anlass: string,
): Promise<void> {
  const data: Record<string, unknown[]> = {};
  let rows = 0;
  for (const name of oldTables) {
    data[name] = await tx.table(name).toArray();
    rows += data[name].length;
  }
  if (rows === 0) return;
  const zeit = new Date().toISOString();
  const table = tx.table<Schnappschuss, number>('schnappschuesse');
  await table.add({
    zeit,
    anlass,
    appVersion: APP_VERSION,
    zusammenfassung: zusammenfassung(data),
    inhalt: { app: 'stoff-app', format: oldFormat, appVersion: 'älter', createdAt: zeit, data },
  });
  const keys = await table.orderBy(':id').primaryKeys();
  if (keys.length > MAX_SCHNAPPSCHUESSE) await table.bulkDelete(keys.slice(0, keys.length - MAX_SCHNAPPSCHUESSE));
}

/** Tabellen mit Nutzerdaten – genau die kommen in die Sicherungsdatei. */
export const DATA_TABLES = [
  'notes',
  'kollektionen',
  'marken',
  'lieferanten',
  'farben',
  'stoffe',
  'farbgruppen',
  'rollen',
  'zutaten',
  'zutatenfarben',
  'modelle',
  'varianten',
  'verlauf',
] as const;
export type DataTableName = (typeof DATA_TABLES)[number];

/** Daten-Tabellen, deren Inhalt an genau einer Kollektion hängt (Feld kollektionId). */
export const KOLLEKTION_TABLES = [
  'farben',
  'stoffe',
  'farbgruppen',
  'rollen',
  'zutaten',
  'zutatenfarben',
  'modelle',
  'varianten',
  'verlauf',
] as const satisfies readonly DataTableName[];

const DATA_TABLE_SET: ReadonlySet<string> = new Set(DATA_TABLES);

/**
 * Hat eine Änderung (Dexie-Ereignis "storagemutated") Nutzerdaten dieser
 * Datenbank betroffen? Die Schlüssel sehen aus wie "idb://stoff-app/kollektionen/".
 * Änderungen an meta/handles/schnappschuesse zählen nicht.
 */
export function isDataChange(parts: Record<string, unknown>, dbName: string = DB_NAME): boolean {
  const prefix = `idb://${dbName}/`;
  return Object.keys(parts).some(
    (key) => key.startsWith(prefix) && DATA_TABLE_SET.has(key.slice(prefix.length).split('/')[0]),
  );
}

/** Die eine Datenbank der laufenden App. Tests legen sich eigene an. */
export const db = new AppDB();

export async function getMeta<T>(database: AppDB, key: string): Promise<T | undefined> {
  const entry = await database.meta.get(key);
  return entry?.value as T | undefined;
}

export async function setMeta(database: AppDB, key: string, value: unknown): Promise<void> {
  await database.meta.put({ key, value });
}
