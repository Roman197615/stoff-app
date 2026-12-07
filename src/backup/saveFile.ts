/**
 * Alle Datei-Fenster der App (Daten sichern, Daten einspielen, automatische
 * Sicherungsdatei wählen) teilen sich EINE id. Chrome öffnet dadurch jedes
 * Fenster in dem Ordner, der zuletzt bei irgendeinem davon benutzt wurde.
 * Beim allerersten Mal startet es in "Dokumente".
 *
 * Ist eine automatische Sicherungsdatei gewählt, starten "Sichern" und
 * "Einspielen" in deren Ordner (`startIn` bekommt den Datei-Griff). Einen
 * Ordnerpfad selbst vorgeben darf eine Webseite nicht.
 */
export const PICKER_ID = 'stoff-app-sicherungen';
export const PICKER_START = 'documents' as const;
export const BACKUP_FILE_TYPES = [
  { description: 'Sicherung der Stoff-App', accept: { 'application/json': ['.json'] } },
];

/**
 * Öffnet in Chrome das "Öffnen"-Fenster im zuletzt benutzten Ordner.
 * Gibt die Datei zurück, null bei "Abbrechen", undefined wenn der Browser
 * das nicht kann (dann das normale Datei-Feld benutzen).
 */
export async function pickBackupFile(
  startIn: FilePickerOptions['startIn'] = PICKER_START,
): Promise<File | null | undefined> {
  if (!window.showOpenFilePicker) return undefined;
  try {
    const [handle] = await window.showOpenFilePicker({ id: PICKER_ID, startIn, types: BACKUP_FILE_TYPES });
    return handle ? await handle.getFile() : null;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return null;
    throw err;
  }
}

/**
 * Speichert die Sicherung als Datei. In Chrome mit "Speichern unter"-Dialog
 * (Die Nutzerin sucht sich den Ordner aus, Chrome merkt sich den Ordner fürs nächste
 * Mal), sonst als normaler Download.
 * Gibt false zurück, wenn die Nutzerin abgebrochen hat.
 */
export async function saveTextFile(
  text: string,
  suggestedName: string,
  startIn: FilePickerOptions['startIn'] = PICKER_START,
): Promise<boolean> {
  if (window.showSaveFilePicker) {
    try {
      const handle = await window.showSaveFilePicker({
        id: PICKER_ID,
        startIn,
        suggestedName,
        types: BACKUP_FILE_TYPES,
      });
      const writable = await handle.createWritable();
      try {
        await writable.write(text);
      } finally {
        await writable.close();
      }
      return true;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return false;
      throw err;
    }
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = suggestedName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}
