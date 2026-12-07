import { useCallback, useEffect, useRef, useState } from 'react';
import { db, getMeta, setMeta } from './db/db';
import { loadNote, saveNote } from './db/notes';
import { backupFileName, BackupError, createBackup, parseBackup, restoreBackup, serializeBackup } from './backup/format';
import {
  chooseAutoFile,
  forgetAutoFile,
  getAutoFileHandle,
  getAutoFileStatus,
  META_LAST_AUTO_WRITE,
  requestAutoFilePermission,
  writeAutoBackupIfAllowed,
  type AutoFileStatus,
} from './backup/autoFile';
import { pickBackupFile, saveTextFile } from './backup/saveFile';
import { checkPersisted, requestPersist, type PersistState } from './storage/persist';
import { useInstall } from './storage/install';
import { formatDateTime } from './format-time';
import { isTestMode, VERSION_LABEL } from './version';

const META_LAST_MANUAL_BACKUP = 'lastBackupAt';
const NOTE_SAVE_DELAY = 400;
const AUTO_FILE_DELAY = 1200;

type Message = { kind: 'ok' | 'error'; text: string } | null;

export default function App() {
  const [loaded, setLoaded] = useState(false);
  const [text, setText] = useState('');
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [lastBackup, setLastBackup] = useState<string | null>(null);
  const [autoStatus, setAutoStatus] = useState<AutoFileStatus>({ kind: 'none' });
  const [lastAutoWrite, setLastAutoWrite] = useState<string | null>(null);
  const [persist, setPersist] = useState<PersistState | 'checking'>('checking');
  const [message, setMessage] = useState<Message>(null);
  const { state: installState, install } = useInstall();

  const noteTimer = useRef<number | undefined>(undefined);
  const autoTimer = useRef<number | undefined>(undefined);
  const pendingText = useRef<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const refreshAutoInfo = useCallback(async (status?: AutoFileStatus) => {
    setAutoStatus(status ?? (await getAutoFileStatus(db)));
    setLastAutoWrite((await getMeta<string>(db, META_LAST_AUTO_WRITE)) ?? null);
  }, []);

  const scheduleAutoWrite = useCallback(() => {
    window.clearTimeout(autoTimer.current);
    autoTimer.current = window.setTimeout(async () => {
      await refreshAutoInfo(await writeAutoBackupIfAllowed(db));
    }, AUTO_FILE_DELAY);
  }, [refreshAutoInfo]);

  // Start: Daten laden, dauerhaften Speicher erbitten, Sicherungsdatei prüfen.
  useEffect(() => {
    (async () => {
      const note = await loadNote(db);
      setText(note?.text ?? '');
      setSavedAt(note?.updatedAt ?? null);
      setLastBackup((await getMeta<string>(db, META_LAST_MANUAL_BACKUP)) ?? null);
      await refreshAutoInfo();
      setLoaded(true);
      setPersist(await checkPersisted());
      setPersist(await requestPersist());
    })().catch((err) => setMessage({ kind: 'error', text: `Daten konnten nicht geladen werden: ${String(err)}` }));
  }, [refreshAutoInfo]);

  const flushNote = useCallback(async () => {
    window.clearTimeout(noteTimer.current);
    const value = pendingText.current;
    if (value === null) return;
    pendingText.current = null;
    const note = await saveNote(db, value);
    setSavedAt(note.updatedAt);
    setDirty(false);
    scheduleAutoWrite();
  }, [scheduleAutoWrite]);

  // Beim Schließen/Wegschalten sofort speichern.
  useEffect(() => {
    const onHide = () => void flushNote();
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [flushNote]);

  const onTextChange = (value: string) => {
    setText(value);
    setDirty(true);
    pendingText.current = value;
    window.clearTimeout(noteTimer.current);
    noteTimer.current = window.setTimeout(() => void flushNote(), NOTE_SAVE_DELAY);
  };

  const onBackup = async () => {
    setMessage(null);
    try {
      await flushNote();
      const now = new Date();
      const saved = await saveTextFile(
        serializeBackup(await createBackup(db, now)),
        backupFileName(now),
        await getAutoFileHandle(db),
      );
      if (!saved) return;
      await setMeta(db, META_LAST_MANUAL_BACKUP, now.toISOString());
      setLastBackup(now.toISOString());
      setMessage({ kind: 'ok', text: `Gesichert als „${backupFileName(now)}“.` });
    } catch (err) {
      setMessage({ kind: 'error', text: `Sichern hat nicht geklappt: ${String(err)}` });
    }
  };

  const onRestoreFile = async (file: File | undefined) => {
    if (fileInput.current) fileInput.current.value = '';
    if (!file) return;
    setMessage(null);
    try {
      const backup = parseBackup(await file.text());
      const from = formatDateTime(backup.createdAt) || 'unbekanntem Datum';
      const ok = window.confirm(
        `Sicherung vom ${from} einspielen?\n\nDas ERSETZT alles, was jetzt in der App steht.`,
      );
      if (!ok) return;
      await flushNote();
      await restoreBackup(db, backup);
      const note = await loadNote(db);
      setText(note?.text ?? '');
      setSavedAt(note?.updatedAt ?? null);
      setDirty(false);
      scheduleAutoWrite();
      setMessage({ kind: 'ok', text: `Sicherung vom ${from} eingespielt.` });
    } catch (err) {
      const text = err instanceof BackupError ? err.message : `Einspielen hat nicht geklappt: ${String(err)}`;
      setMessage({ kind: 'error', text });
    }
  };

  const onRestoreClick = async () => {
    setMessage(null);
    try {
      const file = await pickBackupFile(await getAutoFileHandle(db));
      if (file === undefined) fileInput.current?.click(); // Browser ohne Datei-Fenster-Funktion
      else if (file) await onRestoreFile(file);
    } catch (err) {
      setMessage({ kind: 'error', text: `Datei konnte nicht geöffnet werden: ${String(err)}` });
    }
  };

  const onChooseAutoFile = async () => {
    setMessage(null);
    try {
      const handle = await chooseAutoFile(db);
      if (!handle) return;
      await refreshAutoInfo(await writeAutoBackupIfAllowed(db));
    } catch (err) {
      setMessage({ kind: 'error', text: `Datei konnte nicht gewählt werden: ${String(err)}` });
    }
  };

  const onAllowAutoFile = async () => {
    await requestAutoFilePermission(db);
    await refreshAutoInfo(await writeAutoBackupIfAllowed(db));
  };

  const onForgetAutoFile = async () => {
    await forgetAutoFile(db);
    await refreshAutoInfo();
  };

  const onAskPersist = async () => setPersist(await requestPersist());

  return (
    <div className="page">
      {isTestMode() && (
        <div className="test-stripe" role="status">
          TESTDATEN, nicht bestellen
        </div>
      )}

      <header className="header">
        <h1>Stoff-App</h1>
        <p className="subtitle">Etappe 0 · Speicherprobe</p>
      </header>

      {autoStatus.kind === 'needs-permission' && (
        <div className="banner">
          <span>Die automatische Sicherung wartet auf deine Erlaubnis.</span>
          <button className="primary" onClick={onAllowAutoFile}>
            Weiter in „{autoStatus.fileName}“ sichern
          </button>
        </div>
      )}

      {message && (
        <div className={`message ${message.kind}`} role="alert">
          {message.text}
          <button className="link" onClick={() => setMessage(null)} aria-label="Meldung schließen">
            ✕
          </button>
        </div>
      )}

      <main className="cards">
        <section className="card note-card">
          <h2>Notiz</h2>
          <textarea
            value={text}
            onChange={(e) => onTextChange(e.target.value)}
            onBlur={() => void flushNote()}
            disabled={!loaded}
            placeholder={loaded ? 'Schreib hier etwas hinein …' : 'Lädt …'}
            rows={8}
            aria-label="Notiz"
          />
          <p className="hint">
            {dirty ? 'Speichert …' : savedAt ? `Gespeichert ${formatDateTime(savedAt)}` : 'Noch nichts gespeichert'}
          </p>
        </section>

        <section className="card">
          <h2>Datensicherung</h2>
          <div className="buttons">
            <button className="primary" onClick={onBackup} disabled={!loaded}>
              Daten sichern
            </button>
            <button onClick={() => void onRestoreClick()} disabled={!loaded}>
              Daten einspielen
            </button>
            <input
              ref={fileInput}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={(e) => void onRestoreFile(e.target.files?.[0])}
            />
          </div>
          <p className="hint">Letzte Sicherung: {lastBackup ? formatDateTime(lastBackup) : 'noch nie'}</p>
        </section>

        <section className="card">
          <h2>Automatische Sicherungsdatei</h2>
          <AutoFileInfo status={autoStatus} lastWrite={lastAutoWrite} />
          <div className="buttons">
            {autoStatus.kind !== 'unsupported' && (
              <button onClick={onChooseAutoFile} disabled={!loaded}>
                {autoStatus.kind === 'none' ? 'Datei wählen …' : 'Andere Datei wählen …'}
              </button>
            )}
            {autoStatus.kind === 'needs-permission' && (
              <button className="primary" onClick={onAllowAutoFile}>
                Erlauben
              </button>
            )}
            {autoStatus.kind !== 'none' && autoStatus.kind !== 'unsupported' && (
              <button className="quiet" onClick={onForgetAutoFile}>
                Nicht mehr automatisch sichern
              </button>
            )}
          </div>
        </section>

        <section className="card">
          <h2>Speicher</h2>
          <p className={`state state-${persist}`}>
            Speicher dauerhaft:{' '}
            <strong>
              {persist === 'yes' ? 'ja' : persist === 'no' ? 'nein' : persist === 'checking' ? '…' : 'unbekannt'}
            </strong>
          </p>
          {persist === 'no' && (
            <>
              <p className="hint">
                Kein Grund zur Sorge: Chrome räumt nur auf, wenn die Festplatte fast voll ist. „Ja“ gibt Chrome oft
                erst nach einiger Zeit oder wenn die Seite als Lesezeichen gespeichert ist. Darum zusätzlich die
                automatische Sicherungsdatei einrichten.
              </p>
              <div className="buttons">
                <button onClick={onAskPersist}>Nochmal fragen</button>
              </div>
            </>
          )}
          <p className="state">
            App installiert:{' '}
            <strong>{installState === 'installed' ? 'ja' : 'nein'}</strong>
          </p>
          {installState === 'installable' && (
            <div className="buttons">
              <button className="primary" onClick={() => void install()}>
                Als App installieren
              </button>
            </div>
          )}
        </section>
      </main>

      <footer className="footer">{VERSION_LABEL}</footer>
    </div>
  );
}

function AutoFileInfo({ status, lastWrite }: { status: AutoFileStatus; lastWrite: string | null }) {
  switch (status.kind) {
    case 'unsupported':
      return <p className="hint">Geht nur in Chrome (oder Edge). Bitte „Daten sichern“ benutzen.</p>;
    case 'none':
      return (
        <p className="hint">
          Wähle einmal eine Datei, am besten in deinem iCloud- oder Dropbox-Ordner. Danach schreibt die App jede
          Änderung automatisch dorthin.
        </p>
      );
    case 'needs-permission':
      return (
        <p className="hint">
          Datei: <strong>{status.fileName}</strong> · Chrome braucht nach dem Neustart kurz deine Erlaubnis.
        </p>
      );
    case 'ready':
      return (
        <p className="hint">
          Datei: <strong>{status.fileName}</strong> · zuletzt geschrieben: {lastWrite ? formatDateTime(lastWrite) : 'noch nie'}
        </p>
      );
    case 'error':
      return (
        <p className="hint error-text">
          Datei: <strong>{status.fileName}</strong> · Schreiben hat nicht geklappt ({status.message}). Bitte eine andere
          Datei wählen.
        </p>
      );
  }
}
