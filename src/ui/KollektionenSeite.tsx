import { useState, type FormEvent } from 'react';
import { db } from '../db/db';
import {
  kollektionAendern,
  kollektionAnlegen,
  kollektionLoeschen,
  kollektionTitel,
  kollektionVerlauf,
  LEERE_KOLLEKTION,
  type KollektionEingabe,
} from '../db/kollektionen';
import type { Kollektion } from '../db/modell';
import { beispieldatenAnlegen } from '../db/testdaten';
import { formatDateTime } from '../format-time';
import { Badge, Feld, fehlerText, type Melden } from './common';
import { useLive } from './useLive';

interface Props {
  kollektionen: Kollektion[];
  offen: Kollektion | null;
  oeffnen: (id: string | null) => Promise<void>;
  melden: Melden;
}

export function KollektionenSeite({ kollektionen, offen, oeffnen, melden }: Props) {
  const [neu, setNeu] = useState(false);
  const [bearbeiten, setBearbeiten] = useState(false);
  const hatTest99 = kollektionen.some((k) => k.nummer === '99');

  const anlegen = async (e: KollektionEingabe) => {
    const k = await kollektionAnlegen(db, e);
    await oeffnen(k.id);
    setNeu(false);
    melden('ok', `Kollektion ${kollektionTitel(k)} angelegt und geöffnet.`);
  };

  const aendern = async (e: KollektionEingabe) => {
    if (!offen) return;
    const k = await kollektionAendern(db, offen.id, e);
    setBearbeiten(false);
    melden('ok', `Kollektion ${kollektionTitel(k)} gespeichert.`);
  };

  const loeschen = async () => {
    if (!offen) return;
    const titel = kollektionTitel(offen);
    const ok = window.confirm(
      `Kollektion ${titel} mit allem, was daran hängt, löschen?\n\n` +
        'Vorher macht die App einen Schnappschuss. Unter „Daten & Sicherung“ kannst du sie zurückholen.',
    );
    if (!ok) return;
    try {
      await kollektionLoeschen(db, offen.id);
      await oeffnen(null);
      setBearbeiten(false);
      melden('ok', `Kollektion ${titel} gelöscht. Zurückholen geht unter „Daten & Sicherung“ → Schnappschüsse.`);
    } catch (err) {
      melden('error', fehlerText(err, 'Löschen'));
    }
  };

  const beispiel = async () => {
    try {
      const k = await beispieldatenAnlegen(db);
      await oeffnen(k.id);
      melden('ok', 'TEST-Kollektion 99 mit zwei TEST-Linien und einem TEST-Lieferanten angelegt.');
    } catch (err) {
      melden('error', fehlerText(err, 'Anlegen'));
    }
  };

  return (
    <>
      {offen && (
        <section className="card wide">
          {bearbeiten ? (
            <>
              <h2>Kollektion bearbeiten</h2>
              <KollektionForm
                start={offen}
                eigeneId={offen.id}
                kollektionen={kollektionen}
                speichernText="Speichern"
                onSave={aendern}
                onCancel={() => setBearbeiten(false)}
                melden={melden}
              />
              <div className="danger-zone">
                <button className="quiet danger" onClick={() => void loeschen()}>
                  Kollektion löschen …
                </button>
              </div>
            </>
          ) : (
            <OffeneKollektion k={offen} kollektionen={kollektionen} onEdit={() => setBearbeiten(true)} />
          )}
        </section>
      )}

      <section className="card wide">
        <h2>Alle Kollektionen</h2>
        {kollektionen.length === 0 ? (
          <p className="hint">Noch keine Kollektion. Leg eine neue an oder probier es mit der TEST-Kollektion 99.</p>
        ) : (
          <ul className="rows">
            {kollektionen.map((k) => (
              <li key={k.id} className={k.id === offen?.id ? 'row current' : 'row'}>
                <span className="row-main">
                  <strong>{kollektionTitel(k)}</strong>{' '}
                  {k.istTest && <Badge kind="test">Test</Badge>}{' '}
                  {k.status === 'abgeschlossen' && <Badge kind="muted">abgeschlossen</Badge>}
                </span>
                {k.id === offen?.id ? (
                  <Badge kind="accent">geöffnet</Badge>
                ) : (
                  <button onClick={() => void oeffnen(k.id).then(() => setBearbeiten(false))}>Öffnen</button>
                )}
              </li>
            ))}
          </ul>
        )}

        {neu ? (
          <>
            <h3>Neue Kollektion</h3>
            <KollektionForm
              start={{ ...LEERE_KOLLEKTION, vorgaengerId: offen?.id ?? null }}
              eigeneId={null}
              kollektionen={kollektionen}
              speichernText="Anlegen"
              onSave={anlegen}
              onCancel={() => setNeu(false)}
              melden={melden}
            />
          </>
        ) : (
          <div className="buttons">
            <button className="primary" onClick={() => setNeu(true)}>
              + Neue Kollektion
            </button>
            {!hatTest99 && <button onClick={() => void beispiel()}>TEST-Kollektion 99 anlegen</button>}
          </div>
        )}
      </section>
    </>
  );
}

function OffeneKollektion({ k, kollektionen, onEdit }: { k: Kollektion; kollektionen: Kollektion[]; onEdit: () => void }) {
  const verlauf = useLive(() => kollektionVerlauf(db, k.id), [k.id], []);
  const [alle, setAlle] = useState(false);
  const vorgaengerin = kollektionen.find((x) => x.id === k.vorgaengerId);
  const zeigen = alle ? verlauf : verlauf.slice(0, 5);

  return (
    <>
      <div className="card-head">
        <h2>Kollektion {kollektionTitel(k)}</h2>
        <button onClick={onEdit}>Bearbeiten / umbenennen</button>
      </div>
      <p>
        {k.status === 'aktiv' ? <Badge kind="accent">aktiv</Badge> : <Badge kind="muted">abgeschlossen</Badge>}{' '}
        {k.istTest && <Badge kind="test">Testkollektion</Badge>}
      </p>
      <dl className="facts">
        <dt>Vorgängerin</dt>
        <dd>{vorgaengerin ? kollektionTitel(vorgaengerin) : '–'}</dd>
        <dt>Angelegt</dt>
        <dd>{formatDateTime(k.angelegtAm)}</dd>
        {k.notiz && (
          <>
            <dt>Notiz</dt>
            <dd className="pre">{k.notiz}</dd>
          </>
        )}
      </dl>
      <p className="hint">Farben, Stoffe und Zutaten dieser Kollektion kommen in den nächsten Etappen dazu.</p>

      <h3>Änderungsverlauf</h3>
      {verlauf.length === 0 ? (
        <p className="hint">Noch keine Einträge.</p>
      ) : (
        <ul className="verlauf">
          {zeigen.map((v) => (
            <li key={v.id}>
              <span className="verlauf-zeit">{formatDateTime(v.zeit)}</span> {v.text}
            </li>
          ))}
        </ul>
      )}
      {verlauf.length > 5 && (
        <button className="link more" onClick={() => setAlle(!alle)}>
          {alle ? 'weniger zeigen' : `alle ${verlauf.length} zeigen`}
        </button>
      )}
    </>
  );
}

interface FormProps {
  start: KollektionEingabe;
  eigeneId: string | null;
  kollektionen: Kollektion[];
  speichernText: string;
  onSave: (e: KollektionEingabe) => Promise<void>;
  onCancel: () => void;
  melden: Melden;
}

function KollektionForm({ start, eigeneId, kollektionen, speichernText, onSave, onCancel, melden }: FormProps) {
  const [e, setE] = useState<KollektionEingabe>({
    nummer: start.nummer,
    bezeichnung: start.bezeichnung,
    vorgaengerId: start.vorgaengerId,
    status: start.status,
    istTest: start.istTest,
    notiz: start.notiz,
  });
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof KollektionEingabe>(key: K, value: KollektionEingabe[K]) => setE({ ...e, [key]: value });

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    setBusy(true);
    try {
      await onSave(e);
    } catch (err) {
      melden('error', fehlerText(err, 'Speichern'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="form" onSubmit={(ev) => void submit(ev)}>
      <div className="form-grid">
        <Feld label="Nummer" hint="z. B. 27">
          <input value={e.nummer} onChange={(x) => set('nummer', x.target.value)} autoFocus />
        </Feld>
        <Feld label="Bezeichnung" hint="z. B. HW 2027/28">
          <input value={e.bezeichnung} onChange={(x) => set('bezeichnung', x.target.value)} />
        </Feld>
        <Feld label="Vorgängerin">
          <select value={e.vorgaengerId ?? ''} onChange={(x) => set('vorgaengerId', x.target.value || null)}>
            <option value="">– keine –</option>
            {kollektionen
              .filter((k) => k.id !== eigeneId)
              .map((k) => (
                <option key={k.id} value={k.id}>
                  {kollektionTitel(k)}
                </option>
              ))}
          </select>
        </Feld>
        <Feld label="Status">
          <select value={e.status} onChange={(x) => set('status', x.target.value as KollektionEingabe['status'])}>
            <option value="aktiv">aktiv</option>
            <option value="abgeschlossen">abgeschlossen</option>
          </select>
        </Feld>
      </div>
      <label className="check">
        <input type="checkbox" checked={e.istTest} onChange={(x) => set('istTest', x.target.checked)} />
        Testkollektion (oranger Streifen „TESTDATEN, nicht bestellen“)
      </label>
      <Feld label="Notiz">
        <textarea rows={2} value={e.notiz} onChange={(x) => set('notiz', x.target.value)} />
      </Feld>
      <div className="buttons">
        <button className="primary" type="submit" disabled={busy}>
          {speichernText}
        </button>
        <button type="button" onClick={onCancel}>
          Abbrechen
        </button>
      </div>
    </form>
  );
}
