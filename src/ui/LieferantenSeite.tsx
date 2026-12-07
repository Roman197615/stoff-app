import { useState, type FormEvent } from 'react';
import { db } from '../db/db';
import { EingabeFehler, formatZahl, parseZahl } from '../db/eingabe';
import {
  LEERER_LIEFERANT,
  lieferantenListe,
  lieferantLoeschen,
  lieferantSpeichern,
  MINDESTMENGE_GILT_TEXT,
  stufenText,
  type LieferantEingabe,
} from '../db/lieferanten';
import type { Aufschlagstufe, Lieferant, MindestmengeGilt } from '../db/modell';
import { Badge, Feld, fehlerText, type Melden } from './common';
import { useLive } from './useLive';

export function LieferantenSeite({ melden }: { melden: Melden }) {
  const lieferanten = useLive(() => lieferantenListe(db), [], [] as Lieferant[]);
  const [edit, setEdit] = useState<string | null>(null);

  const speichern = async (e: LieferantEingabe, id?: string) => {
    const l = await lieferantSpeichern(db, e, id);
    setEdit(null);
    melden('ok', `Lieferant „${l.name}“ gespeichert.`);
  };

  const loeschen = async (l: Lieferant) => {
    if (!window.confirm(`Lieferant „${l.name}“ löschen?`)) return;
    try {
      await lieferantLoeschen(db, l.id);
      setEdit(null);
      melden('ok', `Lieferant „${l.name}“ gelöscht.`);
    } catch (err) {
      melden('error', fehlerText(err, 'Löschen'));
    }
  };

  return (
    <section className="card wide">
      <h2>Lieferanten</h2>
      <p className="hint">Gelten für alle Kollektionen. Mindestmenge und Aufschläge braucht später der Bestellrechner.</p>
      {lieferanten.length === 0 && edit !== 'neu' && <p className="hint">Noch kein Lieferant angelegt.</p>}
      <ul className="rows">
        {lieferanten.map((l) =>
          edit === l.id ? (
            <li key={l.id} className="row editing">
              <LieferantForm start={l} onSave={(e) => speichern(e, l.id)} onCancel={() => setEdit(null)} melden={melden} />
              <div className="danger-zone">
                <button className="quiet danger" onClick={() => void loeschen(l)}>
                  Lieferant löschen …
                </button>
              </div>
            </li>
          ) : (
            <li key={l.id} className="row">
              <span className="row-main">
                <strong>{l.name}</strong> {l.hauptlieferant && <Badge kind="accent">Hauptlieferant</Badge>}{' '}
                {l.istTest && <Badge kind="test">Test</Badge>}
                <span className="row-sub">
                  Mindestmenge:{' '}
                  {l.mindestmenge === null
                    ? '–'
                    : `${formatZahl(l.mindestmenge)} m (${MINDESTMENGE_GILT_TEXT[l.mindestmengeGilt]})`}
                </span>
                <span className="row-sub">Aufschlag: {stufenText(l)}</span>
                {l.kontakt && <span className="row-sub pre">{l.kontakt}</span>}
                {l.notiz && <span className="row-sub pre">{l.notiz}</span>}
              </span>
              <span className="row-actions">
                <button onClick={() => setEdit(l.id)}>Bearbeiten</button>
              </span>
            </li>
          ),
        )}
      </ul>
      {edit === 'neu' ? (
        <>
          <h3>Neuer Lieferant</h3>
          <LieferantForm start={LEERER_LIEFERANT} onSave={(e) => speichern(e)} onCancel={() => setEdit(null)} melden={melden} />
        </>
      ) : (
        <div className="buttons">
          <button className="primary" onClick={() => setEdit('neu')}>
            + Neuer Lieferant
          </button>
        </div>
      )}
    </section>
  );
}

/** Im Formular sind Zahlen erst einmal Text, damit man "1,5" in Ruhe tippen kann. */
interface StufeText {
  unterMeter: string;
  prozent: string;
}

interface FormProps {
  start: LieferantEingabe;
  onSave: (e: LieferantEingabe) => Promise<void>;
  onCancel: () => void;
  melden: Melden;
}

function zahl(text: string, was: string): number | null {
  const n = parseZahl(text);
  if (Number.isNaN(n)) throw new EingabeFehler(`„${text}“ bei ${was} ist keine Zahl.`);
  return n;
}

function stufenAusText(stufen: StufeText[]): Aufschlagstufe[] {
  return stufen
    .filter((s) => s.unterMeter.trim() !== '' || s.prozent.trim() !== '')
    .map((s) => ({
      unterMeter: zahl(s.unterMeter, 'der Grenze in Metern') ?? NaN,
      prozent: zahl(s.prozent, 'dem Aufschlag') ?? NaN,
    }));
}

function LieferantForm({ start, onSave, onCancel, melden }: FormProps) {
  const [name, setName] = useState(start.name);
  const [haupt, setHaupt] = useState(start.hauptlieferant);
  const [mindest, setMindest] = useState(formatZahl(start.mindestmenge));
  const [gilt, setGilt] = useState<MindestmengeGilt>(start.mindestmengeGilt);
  const [stufen, setStufen] = useState<StufeText[]>(
    start.aufschlagstufen.map((s) => ({ unterMeter: formatZahl(s.unterMeter), prozent: formatZahl(s.prozent) })),
  );
  const [kontakt, setKontakt] = useState(start.kontakt);
  const [notiz, setNotiz] = useState(start.notiz);

  let vorschau: string;
  try {
    vorschau = stufenText({ hauptlieferant: haupt, aufschlagstufen: stufenAusText(stufen).filter((s) => s.unterMeter > 0 && s.prozent >= 0) });
  } catch {
    vorschau = '…';
  }

  const setStufe = (i: number, key: keyof StufeText, value: string) =>
    setStufen(stufen.map((s, n) => (n === i ? { ...s, [key]: value } : s)));

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    try {
      await onSave({
        name,
        hauptlieferant: haupt,
        mindestmenge: zahl(mindest, 'der Mindestmenge'),
        mindestmengeGilt: gilt,
        aufschlagstufen: stufenAusText(stufen),
        kontakt,
        notiz,
      });
    } catch (err) {
      melden('error', fehlerText(err, 'Speichern'));
    }
  };

  return (
    <form className="form" onSubmit={(ev) => void submit(ev)}>
      <Feld label="Name">
        <input value={name} onChange={(x) => setName(x.target.value)} autoFocus />
      </Feld>
      <label className="check">
        <input type="checkbox" checked={haupt} onChange={(x) => setHaupt(x.target.checked)} />
        Hauptlieferant (die App rechnet hier ohne Aufschlag)
      </label>
      <div className="form-grid">
        <Feld label="Mindestmenge in Metern" hint="leer lassen, wenn es keine gibt">
          <input value={mindest} onChange={(x) => setMindest(x.target.value)} inputMode="decimal" />
        </Feld>
        <Feld label="Mindestmenge gilt">
          <select value={gilt} onChange={(x) => setGilt(x.target.value as MindestmengeGilt)}>
            {Object.entries(MINDESTMENGE_GILT_TEXT).map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        </Feld>
      </div>

      {!haupt && (
        <fieldset className="stufen">
          <legend>Aufschlagstufen</legend>
          {stufen.length === 0 && <p className="hint">Keine Stufen: Dieser Lieferant rechnet ohne Aufschlag.</p>}
          {stufen.map((s, i) => (
            <div className="stufe" key={i}>
              <span>unter</span>
              <input
                aria-label={`Stufe ${i + 1}: Grenze in Metern`}
                value={s.unterMeter}
                onChange={(x) => setStufe(i, 'unterMeter', x.target.value)}
                inputMode="decimal"
              />
              <span>m Aufschlag +</span>
              <input
                aria-label={`Stufe ${i + 1}: Aufschlag in Prozent`}
                value={s.prozent}
                onChange={(x) => setStufe(i, 'prozent', x.target.value)}
                inputMode="decimal"
              />
              <span>%</span>
              <button
                type="button"
                className="icon"
                aria-label={`Stufe ${i + 1} entfernen`}
                title="Stufe entfernen"
                onClick={() => setStufen(stufen.filter((_, n) => n !== i))}
              >
                ✕
              </button>
            </div>
          ))}
          <button type="button" onClick={() => setStufen([...stufen, { unterMeter: '', prozent: '' }])}>
            + Stufe hinzufügen
          </button>
          <p className="hint">So rechnet die App: {vorschau}</p>
        </fieldset>
      )}

      <Feld label="Kontakt" hint="Ansprechperson, Telefon, Mail …">
        <textarea rows={2} value={kontakt} onChange={(x) => setKontakt(x.target.value)} />
      </Feld>
      <Feld label="Notiz">
        <textarea rows={2} value={notiz} onChange={(x) => setNotiz(x.target.value)} />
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
