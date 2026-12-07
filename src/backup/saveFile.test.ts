import { afterEach, describe, expect, it, vi } from 'vitest';
import { PICKER_ID, pickBackupFile, saveTextFile } from './saveFile';

afterEach(() => vi.unstubAllGlobals());

describe('Datei-Fenster merken sich den Ordner', () => {
  it('Sichern und Einspielen benutzen denselben gemerkten Ordner', async () => {
    const file = new File(['{}'], 'Stoff-App_Sicherung_2027-09-15.json');
    const showOpenFilePicker = vi.fn(async () => [{ getFile: async () => file }]);
    const showSaveFilePicker = vi.fn(async () => ({
      createWritable: async () => ({ write: async () => {}, close: async () => {} }),
    }));
    vi.stubGlobal('window', { showOpenFilePicker, showSaveFilePicker });

    await saveTextFile('{}', 'x.json');
    expect(await pickBackupFile()).toBe(file);

    const saveId = (showSaveFilePicker.mock.calls[0] as unknown as [{ id: string }])[0].id;
    const openId = (showOpenFilePicker.mock.calls[0] as unknown as [{ id: string }])[0].id;
    expect(saveId).toBe(PICKER_ID);
    expect(openId).toBe(PICKER_ID);
  });

  it('"Abbrechen" im Öffnen-Fenster ist kein Fehler', async () => {
    vi.stubGlobal('window', {
      showOpenFilePicker: vi.fn(async () => {
        throw new DOMException('abgebrochen', 'AbortError');
      }),
    });
    expect(await pickBackupFile()).toBeNull();
  });

  it('ohne Datei-Fenster-Funktion (andere Browser) meldet es "geht nicht"', async () => {
    vi.stubGlobal('window', {});
    expect(await pickBackupFile()).toBeUndefined();
  });
});
