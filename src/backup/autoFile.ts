import { setMeta, type AppDB } from '../db/db';
import { createBackup, serializeBackup } from './format';
import { BACKUP_FILE_TYPES, PICKER_ID, PICKER_START } from './saveFile';

/**
 * Automatische Sicherungsdatei (File System Access API, nur Chrome/Edge).
 *
 * Die Nutzerin wählt einmal eine Datei (z. B. in iCloud oder Dropbox). Den "Griff"
 * auf diese Datei merkt sich die App in der Tabelle `handles`. Danach wird
 * nach jeder Änderung die komplette Sicherung in diese Datei geschrieben.
 *
 * Nach einem Neustart fragt Chrome ggf. einmal nach, ob die App die Datei
 * weiter benutzen darf. Diese Nachfrage darf nur nach einem Klick kommen,
 * darum gibt es dafür einen eigenen Knopf (requestAutoFilePermission).
 */

const HANDLE_KEY = 'autoBackupFile';
export const META_LAST_AUTO_WRITE = 'lastAutoBackupAt';

export type AutoFileStatus =
  | { kind: 'unsupported' }
  | { kind: 'none' }
  | { kind: 'needs-permission'; fileName: string }
  | { kind: 'ready'; fileName: string }
  | { kind: 'error'; fileName: string; message: string };

export function isAutoFileSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function';
}

export async function getAutoFileHandle(database: AppDB): Promise<FileSystemFileHandle | undefined> {
  return (await database.handles.get(HANDLE_KEY))?.handle;
}

async function permissionOf(handle: FileSystemFileHandle, ask: boolean): Promise<PermissionState> {
  const opts = { mode: 'readwrite' as const };
  if (ask && handle.requestPermission) return handle.requestPermission(opts);
  if (handle.queryPermission) return handle.queryPermission(opts);
  return 'granted';
}

export async function getAutoFileStatus(database: AppDB): Promise<AutoFileStatus> {
  if (!isAutoFileSupported()) return { kind: 'unsupported' };
  const handle = await getAutoFileHandle(database);
  if (!handle) return { kind: 'none' };
  const state = await permissionOf(handle, false);
  return state === 'granted'
    ? { kind: 'ready', fileName: handle.name }
    : { kind: 'needs-permission', fileName: handle.name };
}

/** Öffnet den Chrome-Dialog "Speichern unter" und merkt sich die Datei. */
export async function chooseAutoFile(database: AppDB): Promise<FileSystemFileHandle | undefined> {
  if (!window.showSaveFilePicker) return undefined;
  try {
    const handle = await window.showSaveFilePicker({
      id: PICKER_ID,
      startIn: PICKER_START,
      suggestedName: 'Stoff-App_Automatische-Sicherung.json',
      types: BACKUP_FILE_TYPES,
    });
    await database.handles.put({ key: HANDLE_KEY, handle });
    return handle;
  } catch (err) {
    // Die Nutzerin hat "Abbrechen" geklickt: kein Fehler.
    if (err instanceof DOMException && err.name === 'AbortError') return undefined;
    throw err;
  }
}

export async function forgetAutoFile(database: AppDB): Promise<void> {
  await database.handles.delete(HANDLE_KEY);
}

/** Nur nach einem Klick aufrufen: bittet Chrome um Schreib-Erlaubnis. */
export async function requestAutoFilePermission(database: AppDB): Promise<boolean> {
  const handle = await getAutoFileHandle(database);
  if (!handle) return false;
  return (await permissionOf(handle, true)) === 'granted';
}

/** Schreibt die komplette Sicherung in eine Datei (überschreibt sie). */
export async function writeBackupToHandle(database: AppDB, handle: FileSystemFileHandle, now: Date = new Date()): Promise<void> {
  const text = serializeBackup(await createBackup(database, now));
  const writable = await handle.createWritable();
  try {
    await writable.write(text);
  } finally {
    await writable.close();
  }
  await setMeta(database, META_LAST_AUTO_WRITE, now.toISOString());
}

/**
 * Wird nach jeder Änderung aufgerufen. Schreibt nur, wenn eine Datei gewählt
 * ist UND die Erlaubnis schon da ist (fragt nie von selbst nach).
 * Gibt den neuen Status zurück, damit die Anzeige stimmt.
 */
export async function writeAutoBackupIfAllowed(database: AppDB): Promise<AutoFileStatus> {
  const status = await getAutoFileStatus(database);
  if (status.kind !== 'ready') return status;
  const handle = await getAutoFileHandle(database);
  if (!handle) return { kind: 'none' };
  try {
    await writeBackupToHandle(database, handle);
    return status;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { kind: 'error', fileName: handle.name, message };
  }
}
