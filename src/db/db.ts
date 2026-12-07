import Dexie, { type EntityTable } from 'dexie';

/**
 * Der Speicher der App im Browser (IndexedDB, über Dexie).
 *
 * Zwei Arten von Tabellen:
 *  - DATEN-Tabellen (DATA_TABLES): die Inhalte der Nutzerin. Nur diese wandern in die
 *    Sicherungsdatei und werden beim Einspielen ersetzt.
 *  - GERÄTE-Tabellen (meta, handles): Einstellungen dieses einen Browsers,
 *    z. B. "wann zuletzt gesichert" oder welche Datei automatisch beschrieben
 *    wird. Die gehören nicht in die Sicherung.
 *
 * Neue Tabellen in späteren Etappen:
 *  1. hier als Feld + in einer NEUEN db.version(n+1).stores({...}) eintragen
 *     (alte Versionen nie löschen oder ändern, Dexie baut Schritt für Schritt um),
 *  2. falls es Nutzerdaten sind: in DATA_TABLES aufnehmen,
 *  3. ggf. BACKUP_FORMAT erhöhen und eine Umbauregel in backup/format.ts ergänzen.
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

export const DB_NAME = 'stoff-app';

export class AppDB extends Dexie {
  notes!: EntityTable<Note, 'id'>;
  meta!: EntityTable<MetaEntry, 'key'>;
  handles!: EntityTable<HandleEntry, 'key'>;

  constructor(name: string = DB_NAME) {
    super(name);
    this.version(1).stores({
      notes: 'id',
      meta: 'key',
      handles: 'key',
    });
  }
}

/** Tabellen mit Nutzerdaten – genau die kommen in die Sicherungsdatei. */
export const DATA_TABLES = ['notes'] as const;
export type DataTableName = (typeof DATA_TABLES)[number];

/** Die eine Datenbank der laufenden App. Tests legen sich eigene an. */
export const db = new AppDB();

export async function getMeta<T>(database: AppDB, key: string): Promise<T | undefined> {
  const entry = await database.meta.get(key);
  return entry?.value as T | undefined;
}

export async function setMeta(database: AppDB, key: string, value: unknown): Promise<void> {
  await database.meta.put({ key, value });
}
