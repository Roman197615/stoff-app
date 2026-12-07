import { createBackup, migrateBackup, restoreBackup, BackupError, type BackupFile } from '../backup/format';
import { formatDateTime } from '../format-time';
import { APP_VERSION } from '../version';
import { MAX_SCHNAPPSCHUESSE, type AppDB, type Schnappschuss } from './db';
import { zusammenfassung } from './zusammenfassung';

/**
 * Schnappschüsse: Kopien des ganzen Datenstands im Browser, die letzten 10.
 * Automatisch vor jedem Einspielen, Zurückholen, Löschen einer Kollektion und
 * vor jedem Datenbank-Umbau (siehe db.ts). Gehören zum Gerät, nicht in die Sicherung.
 */

export async function schnappschussMachen(database: AppDB, anlass: string, now: Date = new Date()): Promise<number> {
  const inhalt = await createBackup(database, now);
  const id = await database.schnappschuesse.add({
    zeit: now.toISOString(),
    anlass,
    appVersion: APP_VERSION,
    zusammenfassung: zusammenfassung(inhalt.data),
    inhalt,
  });
  await aufraeumen(database);
  return id as number;
}

async function aufraeumen(database: AppDB): Promise<void> {
  const keys = await database.schnappschuesse.toCollection().primaryKeys();
  if (keys.length > MAX_SCHNAPPSCHUESSE) {
    await database.schnappschuesse.bulkDelete(keys.slice(0, keys.length - MAX_SCHNAPPSCHUESSE));
  }
}

/** Alle Schnappschüsse, jüngster zuerst. */
export async function schnappschuesseListe(database: AppDB): Promise<Schnappschuss[]> {
  return (await database.schnappschuesse.toArray()).reverse();
}

/** Spielt eine Sicherung ein, nachdem der jetzige Stand als Schnappschuss gemerkt wurde. */
export async function einspielenMitSchnappschuss(database: AppDB, backup: BackupFile, now: Date = new Date()): Promise<void> {
  await schnappschussMachen(database, 'Vor dem Einspielen einer Sicherung', now);
  await restoreBackup(database, backup);
}

/** Holt einen Schnappschuss zurück. Der jetzige Stand wird vorher selbst zum Schnappschuss. */
export async function schnappschussZurueckholen(database: AppDB, id: number, now: Date = new Date()): Promise<Schnappschuss> {
  const s = await database.schnappschuesse.get(id);
  if (!s) throw new BackupError('Diesen Schnappschuss gibt es nicht mehr.');
  const backup = migrateBackup(s.inhalt);
  await schnappschussMachen(database, `Vor dem Zurückholen des Stands vom ${formatDateTime(s.zeit)}`, now);
  await restoreBackup(database, backup);
  return s;
}
