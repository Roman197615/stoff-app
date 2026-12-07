import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppDB, getMeta } from '../db/db';
import { saveNote } from '../db/notes';
import { getAutoFileStatus, META_LAST_AUTO_WRITE, writeAutoBackupIfAllowed, writeBackupToHandle } from './autoFile';
import { BACKUP_FORMAT, importBackupText } from './format';

/** Nachgebaute Datei, wie Chrome sie über die File System Access API liefert. */
function fakeHandle(name: string, permission: PermissionState = 'granted') {
  const file = { content: '' };
  const handle = {
    kind: 'file',
    name,
    queryPermission: vi.fn(async () => permission),
    requestPermission: vi.fn(async () => permission),
    createWritable: vi.fn(async () => {
      let buffer = '';
      return {
        write: async (text: string) => {
          buffer += text;
        },
        close: async () => {
          file.content = buffer;
        },
      };
    }),
  };
  return { handle: handle as unknown as FileSystemFileHandle, file, mock: handle };
}

let counter = 0;
let database: AppDB;

/**
 * Merkt sich die nachgebaute Datei in der App. (Ein echter Chrome-Datei-Griff
 * lässt sich in IndexedDB ablegen, unsere Attrappe nicht, darum hier vorgetäuscht.)
 */
function rememberHandle(handle: FileSystemFileHandle) {
  vi.spyOn(database.handles, 'get').mockResolvedValue({ key: 'autoBackupFile', handle });
}

beforeEach(async () => {
  database = new AppDB(`auto-${++counter}`);
  await database.open();
  // So tun, als liefe die App in Chrome.
  vi.stubGlobal('window', { showSaveFilePicker: vi.fn() });
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await database.delete();
});

describe('Automatische Sicherungsdatei', () => {
  it('meldet "geht nicht", wenn der Browser es nicht kann', async () => {
    vi.stubGlobal('window', {});
    expect(await getAutoFileStatus(database)).toEqual({ kind: 'unsupported' });
  });

  it('meldet "keine Datei gewählt" am Anfang', async () => {
    expect(await getAutoFileStatus(database)).toEqual({ kind: 'none' });
  });

  it('schreibt eine vollständige Sicherung in die Datei, die sich wieder einspielen lässt', async () => {
    const { handle, file } = fakeHandle('Sicherung.json');
    await saveNote(database, 'TEST automatisch gesichert');
    const now = new Date('2027-09-15T08:00:00.000Z');
    await writeBackupToHandle(database, handle, now);

    expect(JSON.parse(file.content)).toMatchObject({ app: 'stoff-app', format: BACKUP_FORMAT });
    expect(await getMeta(database, META_LAST_AUTO_WRITE)).toBe(now.toISOString());

    await database.notes.clear();
    await importBackupText(database, file.content);
    expect((await database.notes.toArray())[0]?.text).toBe('TEST automatisch gesichert');
  });

  it('schreibt nach einer Änderung, wenn die Erlaubnis da ist', async () => {
    const { handle, file } = fakeHandle('Sicherung.json', 'granted');
    rememberHandle(handle);
    await saveNote(database, 'Version 1');
    expect(await writeAutoBackupIfAllowed(database)).toEqual({ kind: 'ready', fileName: 'Sicherung.json' });
    expect(file.content).toContain('Version 1');

    await saveNote(database, 'Version 2');
    await writeAutoBackupIfAllowed(database);
    expect(file.content).toContain('Version 2');
    expect(file.content).not.toContain('Version 1');
  });

  it('fragt nie von selbst nach und schreibt nicht, solange die Erlaubnis fehlt (z. B. nach Neustart)', async () => {
    const { handle, file, mock } = fakeHandle('Sicherung.json', 'prompt');
    rememberHandle(handle);
    await saveNote(database, 'noch nicht in der Datei');

    expect(await writeAutoBackupIfAllowed(database)).toEqual({ kind: 'needs-permission', fileName: 'Sicherung.json' });
    expect(mock.requestPermission).not.toHaveBeenCalled();
    expect(mock.createWritable).not.toHaveBeenCalled();
    expect(file.content).toBe('');
  });

  it('meldet einen Schreibfehler, statt abzustürzen', async () => {
    const { handle, mock } = fakeHandle('Sicherung.json');
    mock.createWritable.mockRejectedValueOnce(new Error('Datei gesperrt'));
    rememberHandle(handle);
    expect(await writeAutoBackupIfAllowed(database)).toEqual({
      kind: 'error',
      fileName: 'Sicherung.json',
      message: 'Datei gesperrt',
    });
  });
});
