import { useCallback, useEffect, useRef, useState } from 'react';
import { db, getMeta, setMeta, type Schnappschuss } from '../db/db';
import { loadNote, saveNote } from '../db/notes';
import { einspielenMitSchnappschuss, schnappschuesseListe, schnappschussZurueckholen } from '../db/schnappschuesse';
import { zusammenfassung } from '../db/zusammenfassung';
import { backupFileName, createBackup, parseBackup, serializeBackup } from '../backup/format';
import { getAutoFileHandle, type AutoFileStatus } from '../backup/autoFile';
import { pickBackupFile, saveTextFile } from '../backup/saveFile';
import type { PersistState } from '../storage/persist';
import { formatDateTime } from '../format-time';
import { fehlerText, type Melden } from './common';
import { useLive } from './useLive';

const META_LAST_MANUAL_BACKUP = 'lastBackupAt';
const NOTE_SAVE_DELAY = 400;

interface Props {
  melden: Melden;
  autoStatus: AutoFileStatus;
  lastAutoWrite: string | null;
  onChooseAutoFile: () => Promise<void>;
  onAllowAutoFile: () => Promise<void>;
  onForgetAutoFile: () => Promise<void>;
  persist: PersistState | 'checking';
  onAskPersist: () => Promise<void>;
  installState: string;
  onInstall: () => Promise<void>;
}

export function DatenSeite(p: Props) {
  const { melden } = p;
  const lastBackup = useLive(() => getMeta<string>(db, META_LAST_MANUAL_BACKUP), [], undefined);
  const schnappschuesse = useLive(() => schnappschuesseListe(db), [], [] as Schnappschuss[]);
  const fileInput = useRef<HTMLInputElement>(null);

  const onBackup = async () => {
    try {
      (document.activeElement as HTMLElement | null)?.blur(); // offene Notiz zuerst speichern
      const now = new Date();
      const saved = await saveTextFile(
        serializeBackup(await createBackup(db, now)),
        backupFileName(now),
        await getAutoFileHandle(db),
      );
      if (!saved) return;
      await setMeta(db, META_LAST_MANUAL_BACKUP, now.toISOString());
      melden('ok', `Gesichert als „${backupFileName(now)}“.`);
    } catch (err) {
      melden('error', fehlerText(err, 'Sichern'));
    }
  };

  const onRestoreFile = async (file: File | undefined) => {
    if (fileInput.current) fileInput.current.value = '';
    if (!file) return;
    try {
      const backup = parseBackup(await file.text());
      const from = formatDateTime(backup.createdAt) || 'unbekanntem Datum';
      const ok = window.confirm(
        `Sicherung vom ${from} einspielen?\n\nInhalt: ${zusammenfassung(backup.data)}\n\n` +
          'Das ERSETZT alles, was jetzt in der App steht. Der jetzige Stand wird vorher als Schnappschuss gemerkt.',
      );
      if (!ok) return;
      await einspielenMitSchnappschuss(db, backup);
      melden('ok', `Sicherung vom ${from} eingespielt. Der vorige Stand liegt bei den Schnappschüssen.`);
    } catch (err) {
      melden('error', fehlerText(err, 'Einspielen'));
    }
  };

  const onRestoreClick = async () => {
    try {
      const file = await pickBackupFile(await getAutoFileHandle(db));
      if (file === undefined) fileInput.current?.click(); // Browser ohne Datei-Fenster-Funktion
      else if (file) await onRestoreFile(file);
    } catch (err) {
      melden('error', fehlerText(err, 'Datei öffnen'));
    }
  };

  const onZurueckholen = async (s: Schnappschuss) => {
    const ok = window.confirm(
      `Stand vom ${formatDateTime(s.zeit)} zurückholen?\n(${s.anlass}: ${s.zusammenfassung})\n\n` +
        'Das ERSETZT alles, was jetzt in der App steht. Der jetzige Stand wird vorher selbst zum Schnappschuss.',
    );
    if (!ok || s.id === undefined) return;
    try {
      await schnappschussZurueckholen(db, s.id);
      melden('ok', `Stand vom ${formatDateTime(s.zeit)} zurückgeholt.`);
    } catch (err) {
      melden('error', fehlerText(err, 'Zurückholen'));
    }
  };

  const { autoStatus, persist, installState } = p;

  return (
    <>
      <section className="card">
        <h2>Datensicherung</h2>
        <div className="buttons">
          <button className="primary" onClick={() => void onBackup()}>
            Daten sichern
          </button>
          <button onClick={() => void onRestoreClick()}>Daten einspielen</button>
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
        <AutoFileInfo status={autoStatus} lastWrite={p.lastAutoWrite} />
        <div className="buttons">
          {autoStatus.kind !== 'unsupported' && (
            <button onClick={() => void p.onChooseAutoFile()}>
              {autoStatus.kind === 'none' ? 'Datei wählen …' : 'Andere Datei wählen …'}
            </button>
          )}
          {autoStatus.kind === 'needs-permission' && (
            <button className="primary" onClick={() => void p.onAllowAutoFile()}>
              Erlauben
            </button>
          )}
          {autoStatus.kind !== 'none' && autoStatus.kind !== 'unsupported' && (
            <button className="quiet" onClick={() => void p.onForgetAutoFile()}>
              Nicht mehr automatisch sichern
            </button>
          )}
        </div>
      </section>

      <section className="card wide">
        <h2>Schnappschüsse</h2>
        <p className="hint">
          Die App merkt sich automatisch den Stand vor jedem Einspielen, vor dem Löschen einer Kollektion und vor jedem
          Umbau auf eine neue Datenversion. Die letzten 10 bleiben hier im Browser.
        </p>
        {schnappschuesse.length === 0 ? (
          <p className="hint">Noch keine Schnappschüsse.</p>
        ) : (
          <ul className="rows">
            {schnappschuesse.map((s) => (
              <li className="row" key={s.id}>
                <span className="row-main">
                  <strong>{formatDateTime(s.zeit)}</strong> · {s.anlass}
                  <span className="row-sub">{s.zusammenfassung}</span>
                </span>
                <button onClick={() => void onZurueckholen(s)}>Zurückholen</button>
              </li>
            ))}
          </ul>
        )}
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
              Kein Grund zur Sorge: Chrome räumt nur auf, wenn die Festplatte fast voll ist. „Ja“ gibt Chrome oft erst
              nach einiger Zeit. Darum zusätzlich die automatische Sicherungsdatei einrichten.
            </p>
            <div className="buttons">
              <button onClick={() => void p.onAskPersist()}>Nochmal fragen</button>
            </div>
          </>
        )}
        <p className="state">
          App installiert: <strong>{installState === 'installed' ? 'ja' : 'nein'}</strong>
        </p>
        {installState === 'installable' && (
          <div className="buttons">
            <button className="primary" onClick={() => void p.onInstall()}>
              Als App installieren
            </button>
          </div>
        )}
      </section>

      <Notizzettel melden={melden} />
    </>
  );
}

/** Der Notizzettel aus Etappe 0: ein freies Textfeld, wird sofort gespeichert. */
function Notizzettel({ melden }: { melden: Melden }) {
  const note = useLive(() => loadNote(db).then((n) => n ?? null), [], undefined);
  const [text, setText] = useState('');
  const [dirty, setDirty] = useState(false);
  const pending = useRef<string | null>(null);
  const timer = useRef<number | undefined>(undefined);

  // Neuer Stand aus der Datenbank (z. B. nach dem Einspielen), solange nicht getippt wird.
  useEffect(() => {
    if (note !== undefined && pending.current === null) setText(note?.text ?? '');
  }, [note]);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    const value = pending.current;
    if (value === null) return;
    try {
      await saveNote(db, value);
    } catch (err) {
      melden('error', fehlerText(err, 'Speichern der Notiz'));
    }
    if (pending.current === value) pending.current = null;
    setDirty(pending.current !== null);
  }, [melden]);

  useEffect(() => {
    const onHide = () => void flush();
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onHide);
      void flush();
    };
  }, [flush]);

  const onChange = (value: string) => {
    setText(value);
    setDirty(true);
    pending.current = value;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), NOTE_SAVE_DELAY);
  };

  return (
    <section className="card wide">
      <h2>Notizzettel</h2>
      <textarea
        value={text}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => void flush()}
        disabled={note === undefined}
        placeholder={note === undefined ? 'Lädt …' : 'Schreib hier etwas hinein …'}
        rows={5}
        aria-label="Notizzettel"
      />
      <p className="hint">
        {dirty ? 'Speichert …' : note?.updatedAt ? `Gespeichert ${formatDateTime(note.updatedAt)}` : 'Noch nichts gespeichert'}
      </p>
    </section>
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
