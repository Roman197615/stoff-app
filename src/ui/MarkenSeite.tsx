import { useState, type FormEvent } from 'react';
import { db } from '../db/db';
import { LEERE_MARKE, markeLoeschen, markenListe, markeSpeichern, markeVerschieben, type MarkeEingabe } from '../db/marken';
import type { Marke } from '../db/modell';
import { Badge, Feld, fehlerText, type Melden } from './common';
import { useLive } from './useLive';

export function MarkenSeite({ melden }: { melden: Melden }) {
  const marken = useLive(() => markenListe(db), [], [] as Marke[]);
  /** id der Marke, die gerade bearbeitet wird; 'neu' = neue Marke */
  const [edit, setEdit] = useState<string | null>(null);

  const speichern = async (e: MarkeEingabe, id?: string) => {
    const m = await markeSpeichern(db, e, id);
    setEdit(null);
    melden('ok', `Marke „${m.name}“ gespeichert.`);
  };

  const loeschen = async (m: Marke) => {
    if (!window.confirm(`Marke „${m.name}“ löschen?`)) return;
    try {
      await markeLoeschen(db, m.id);
      setEdit(null);
      melden('ok', `Marke „${m.name}“ gelöscht.`);
    } catch (err) {
      melden('error', fehlerText(err, 'Löschen'));
    }
  };

  return (
    <section className="card wide">
      <h2>Marken und Linien</h2>
      <p className="hint">
        Gelten für alle Kollektionen. Später bekommt jeder Stoff, jede Zutat und jedes Modell seine Linie(n).
      </p>
      {marken.length === 0 && edit !== 'neu' && <p className="hint">Noch keine Marke angelegt.</p>}
      <ul className="rows">
        {marken.map((m, i) =>
          edit === m.id ? (
            <li key={m.id} className="row editing">
              <MarkeForm start={m} onSave={(e) => speichern(e, m.id)} onCancel={() => setEdit(null)} melden={melden} />
              <div className="danger-zone">
                <button className="quiet danger" onClick={() => void loeschen(m)}>
                  Marke löschen …
                </button>
              </div>
            </li>
          ) : (
            <li key={m.id} className="row">
              <span className="row-main">
                <strong>{m.name}</strong> {m.kurzname && <Badge kind="muted">{m.kurzname}</Badge>}{' '}
                {m.istTest && <Badge kind="test">Test</Badge>}
                {m.notiz && <span className="row-sub">{m.notiz}</span>}
              </span>
              <span className="row-actions">
                <button className="icon" title="nach oben" aria-label="nach oben" disabled={i === 0} onClick={() => void markeVerschieben(db, m.id, -1)}>
                  ↑
                </button>
                <button
                  className="icon"
                  title="nach unten"
                  aria-label="nach unten"
                  disabled={i === marken.length - 1}
                  onClick={() => void markeVerschieben(db, m.id, 1)}
                >
                  ↓
                </button>
                <button onClick={() => setEdit(m.id)}>Bearbeiten</button>
              </span>
            </li>
          ),
        )}
      </ul>
      {edit === 'neu' ? (
        <>
          <h3>Neue Marke</h3>
          <MarkeForm start={LEERE_MARKE} onSave={(e) => speichern(e)} onCancel={() => setEdit(null)} melden={melden} />
        </>
      ) : (
        <div className="buttons">
          <button className="primary" onClick={() => setEdit('neu')}>
            + Neue Marke
          </button>
        </div>
      )}
    </section>
  );
}

interface FormProps {
  start: MarkeEingabe;
  onSave: (e: MarkeEingabe) => Promise<void>;
  onCancel: () => void;
  melden: Melden;
}

function MarkeForm({ start, onSave, onCancel, melden }: FormProps) {
  const [e, setE] = useState<MarkeEingabe>({ name: start.name, kurzname: start.kurzname, notiz: start.notiz });
  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    try {
      await onSave(e);
    } catch (err) {
      melden('error', fehlerText(err, 'Speichern'));
    }
  };
  return (
    <form className="form" onSubmit={(ev) => void submit(ev)}>
      <div className="form-grid">
        <Feld label="Name" hint="z. B. Damen">
          <input value={e.name} onChange={(x) => setE({ ...e, name: x.target.value })} autoFocus />
        </Feld>
        <Feld label="Kurzname" hint="für Listen, z. B. D">
          <input value={e.kurzname} onChange={(x) => setE({ ...e, kurzname: x.target.value })} />
        </Feld>
      </div>
      <Feld label="Notiz">
        <textarea rows={2} value={e.notiz} onChange={(x) => setE({ ...e, notiz: x.target.value })} />
      </Feld>
      <div className="buttons">
        <button className="primary" type="submit">
          Speichern
        </button>
        <button type="button" onClick={onCancel}>
          Abbrechen
        </button>
      </div>
    </form>
  );
}
