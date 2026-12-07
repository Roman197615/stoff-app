import Dexie from 'dexie';
import { useCallback, useEffect, useRef, useState } from 'react';
import { db, getMeta, isDataChange, setMeta } from './db/db';
import { kollektionenListe, kollektionTitel, zeigtTestStreifen } from './db/kollektionen';
import type { Kollektion } from './db/modell';
import {
  chooseAutoFile,
  forgetAutoFile,
  getAutoFileStatus,
  META_LAST_AUTO_WRITE,
  requestAutoFilePermission,
  writeAutoBackupIfAllowed,
  type AutoFileStatus,
} from './backup/autoFile';
import { checkPersisted, requestPersist, type PersistState } from './storage/persist';
import { useInstall } from './storage/install';
import { VERSION_LABEL } from './version';
import { fehlerText, type Message } from './ui/common';
import { useLive } from './ui/useLive';
import { KollektionenSeite } from './ui/KollektionenSeite';
import { MarkenSeite } from './ui/MarkenSeite';
import { LieferantenSeite } from './ui/LieferantenSeite';
import { DatenSeite } from './ui/DatenSeite';

const AUTO_FILE_DELAY = 1200;
/** Geräte-Einstellung: welche Kollektion gerade offen ist */
const META_OFFENE_KOLLEKTION = 'offeneKollektion';

const SEITEN = [
  { key: 'kollektion', titel: 'Kollektion' },
  { key: 'marken', titel: 'Marken' },
  { key: 'lieferanten', titel: 'Lieferanten' },
  { key: 'daten', titel: 'Daten & Sicherung' },
] as const;
type Seite = (typeof SEITEN)[number]['key'];

function seiteAusAdresse(): Seite {
  const h = window.location.hash.replace('#', '');
  return SEITEN.some((s) => s.key === h) ? (h as Seite) : 'kollektion';
}

export default function App() {
  const [seite, setSeite] = useState<Seite>(seiteAusAdresse);
  const [message, setMessage] = useState<Message>(null);
  const [autoStatus, setAutoStatus] = useState<AutoFileStatus>({ kind: 'none' });
  const [lastAutoWrite, setLastAutoWrite] = useState<string | null>(null);
  const [persist, setPersist] = useState<PersistState | 'checking'>('checking');
  const { state: installState, install } = useInstall();
  const autoTimer = useRef<number | undefined>(undefined);

  const kollektionen = useLive(() => kollektionenListe(db), [], undefined as Kollektion[] | undefined);
  const offeneId = useLive(() => getMeta<string>(db, META_OFFENE_KOLLEKTION), [], undefined);
  const offen = kollektionen?.find((k) => k.id === offeneId) ?? null;

  const melden = useCallback((kind: 'ok' | 'error', text: string) => setMessage({ kind, text }), []);

  const oeffnen = useCallback(async (id: string | null) => {
    await setMeta(db, META_OFFENE_KOLLEKTION, id);
  }, []);

  const refreshAutoInfo = useCallback(async (status?: AutoFileStatus) => {
    setAutoStatus(status ?? (await getAutoFileStatus(db)));
    setLastAutoWrite((await getMeta<string>(db, META_LAST_AUTO_WRITE)) ?? null);
  }, []);

  // Navigation über die Adresse (#marken …), damit "Zurück" im Browser geht.
  useEffect(() => {
    const onHash = () => setSeite(seiteAusAdresse());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Start: Sicherungsdatei prüfen, dauerhaften Speicher erbitten.
  useEffect(() => {
    (async () => {
      await refreshAutoInfo();
      setPersist(await checkPersisted());
      setPersist(await requestPersist());
    })().catch((err) => melden('error', fehlerText(err, 'Laden')));
  }, [refreshAutoInfo, melden]);

  // Nach JEDER Änderung an den Daten (egal wo) die automatische Sicherungsdatei schreiben.
  useEffect(() => {
    const onChange = (parts: Record<string, unknown>) => {
      if (!isDataChange(parts, db.name)) return;
      window.clearTimeout(autoTimer.current);
      autoTimer.current = window.setTimeout(async () => {
        await refreshAutoInfo(await writeAutoBackupIfAllowed(db));
      }, AUTO_FILE_DELAY);
    };
    Dexie.on('storagemutated', onChange);
    return () => Dexie.on.storagemutated.unsubscribe(onChange);
  }, [refreshAutoInfo]);

  const onChooseAutoFile = async () => {
    try {
      const handle = await chooseAutoFile(db);
      if (!handle) return;
      await refreshAutoInfo(await writeAutoBackupIfAllowed(db));
    } catch (err) {
      melden('error', fehlerText(err, 'Datei wählen'));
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

  const geheZu = (s: Seite) => {
    setMessage(null);
    window.location.hash = s;
  };

  return (
    <div className="page">
      {zeigtTestStreifen(offen) && (
        <div className="test-stripe" role="status">
          TESTDATEN, nicht bestellen
        </div>
      )}

      <header className="header">
        <div className="header-top">
          <h1>Stoff-App</h1>
          {kollektionen && kollektionen.length > 0 && (
            <label className="kollektion-wahl">
              <span>Kollektion</span>
              <select
                value={offen?.id ?? ''}
                onChange={(e) => void oeffnen(e.target.value || null)}
                aria-label="Geöffnete Kollektion"
              >
                {!offen && <option value="">– bitte wählen –</option>}
                {kollektionen.map((k) => (
                  <option key={k.id} value={k.id}>
                    {kollektionTitel(k)}
                    {k.istTest ? ' (Test)' : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <nav className="tabs" aria-label="Bereiche">
          {SEITEN.map((s) => (
            <button
              key={s.key}
              className={s.key === seite ? 'tab active' : 'tab'}
              aria-current={s.key === seite ? 'page' : undefined}
              onClick={() => geheZu(s.key)}
            >
              {s.titel}
            </button>
          ))}
        </nav>
      </header>

      {autoStatus.kind === 'needs-permission' && (
        <div className="banner">
          <span>Die automatische Sicherung wartet auf deine Erlaubnis.</span>
          <button className="primary" onClick={() => void onAllowAutoFile()}>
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
        {kollektionen === undefined ? (
          <p className="hint">Lädt …</p>
        ) : seite === 'kollektion' ? (
          <KollektionenSeite kollektionen={kollektionen} offen={offen} oeffnen={oeffnen} melden={melden} />
        ) : seite === 'marken' ? (
          <MarkenSeite melden={melden} />
        ) : seite === 'lieferanten' ? (
          <LieferantenSeite melden={melden} />
        ) : (
          <DatenSeite
            melden={melden}
            autoStatus={autoStatus}
            lastAutoWrite={lastAutoWrite}
            onChooseAutoFile={onChooseAutoFile}
            onAllowAutoFile={onAllowAutoFile}
            onForgetAutoFile={onForgetAutoFile}
            persist={persist}
            onAskPersist={async () => setPersist(await requestPersist())}
            installState={installState}
            onInstall={async () => void (await install())}
          />
        )}
      </main>

      <footer className="footer">{VERSION_LABEL}</footer>
    </div>
  );
}
