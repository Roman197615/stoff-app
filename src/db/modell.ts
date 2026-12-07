/**
 * Das Datenmodell der App (Bauplan Abschnitt 2), als TypeScript-Typen.
 *
 * Grundregeln:
 *  - Jeder Datensatz hat eine `id` (zufällige Kennung, ändert sich nie).
 *  - Verweise immer über die id, nie über Namen oder Kürzel. Wird ein Name
 *    geändert, zeigen alle Listen sofort den neuen (Regel 5).
 *  - Pflicht sind nur Name bzw. Kürzel. Leere Felder sind "vorläufig" (Regel 6).
 *  - Nichts wird gesperrt, alles bleibt änderbar (Regel 7).
 *  - Marken und Lieferanten gelten über alle Kollektionen. Alles andere hängt
 *    an genau EINER Kollektion (`kollektionId`).
 *
 * Neue Felder ohne Index brauchen keinen Datenbank-Umbau (IndexedDB speichert
 * ganze Objekte). Ältere Datensätze haben das Feld dann einfach nicht: beim
 * Lesen immer mit einem Ersatzwert rechnen (`?? ''`, `?? null`).
 *
 * Oberfläche: Etappe 1 = Kollektion, Marke, Lieferant. Die übrigen Typen
 * bekommen ihre Formulare in den Etappen 2, 4 und 6.
 */

// ---------- über alle Kollektionen ----------

/** Marke bzw. Linie (z. B. Damen, Herren). */
export interface Marke {
  id: string;
  name: string;
  /** kurze Form für Listen, z. B. "D" */
  kurzname: string;
  notiz: string;
  /** Anzeige-Reihenfolge (kleiner = weiter oben) */
  reihenfolge: number;
  istTest: boolean;
}

/** Eine Aufschlagstufe: Bestellung UNTER `unterMeter` kostet `prozent` mehr. */
export interface Aufschlagstufe {
  unterMeter: number;
  prozent: number;
}

/** Wofür die Mindestmenge gilt. Noch offen = steht noch nicht fest. */
export type MindestmengeGilt = 'offen' | 'rolle' | 'stoff' | 'bestellung';

export interface Lieferant {
  id: string;
  name: string;
  /** Hauptlieferant: die App rechnet ohne Aufschlag */
  hauptlieferant: boolean;
  /** Mindestmenge in Metern, null = keine/unbekannt */
  mindestmenge: number | null;
  mindestmengeGilt: MindestmengeGilt;
  /** aufsteigend nach unterMeter sortiert */
  aufschlagstufen: Aufschlagstufe[];
  kontakt: string;
  notiz: string;
  istTest: boolean;
}

// ---------- pro Kollektion ----------

export type KollektionStatus = 'aktiv' | 'abgeschlossen';

export interface Kollektion {
  id: string;
  /** z. B. "27" (Text, weil auch "18a" o. ä. denkbar ist) */
  nummer: string;
  /** z. B. "HW 2027/28" */
  bezeichnung: string;
  /** Kollektion, aus der diese hervorgeht (Etappe 8) */
  vorgaengerId: string | null;
  status: KollektionStatus;
  /** Testkollektion: oranger Streifen "TESTDATEN, nicht bestellen" */
  istTest: boolean;
  notiz: string;
  angelegtAm: string;
  geaendertAm: string;
}

/** Farbe einer Kollektion. Der Buchstabe wird aus dem Namen berechnet (Etappe 3). */
export interface Farbe {
  id: string;
  kollektionId: string;
  name: string;
  notiz: string;
}

/** Stoff: ein Kürzel = ein Stoff, egal in welcher Linie. */
export interface Stoff {
  id: string;
  kollektionId: string;
  kuerzel: string;
  name: string;
  lieferantId: string | null;
  /** € pro Meter */
  meterpreis: number | null;
  anmerkung: string;
}

export type Bestaetigung = 'vorlaeufig' | 'bestaetigt';

/** Eine Zeile der Stoffbreiten: Farben eines Stoffs mit gleicher Breite/Zusammensetzung. */
export interface Farbgruppe {
  id: string;
  kollektionId: string;
  stoffId: string;
  markeIds: string[];
  /** wie die Nutzerin es schreibt, z. B. "1,45-1,50 m" */
  breiteText: string;
  breiteCm: number | null;
  breiteMusterung: string;
  zusammensetzung: string;
  /** Code für die Pflegesymbol-Schrift, z. B. "b9:Wz" */
  pflegeCode: string;
  designNummer: string;
  status: Bestaetigung;
  notiz: string;
}

/** Rolle = Stoff × Farbe: das, was bestellt, geliefert und geschnitten wird. */
export interface Rolle {
  id: string;
  kollektionId: string;
  stoffId: string;
  farbgruppeId: string;
  farbeId: string;
  bestellteMeter: number | null;
  gelieferteMeter: number | null;
  lieferantenFarbe: string;
  fleckerlErledigt: boolean;
}

export type ZutatArt =
  | 'knopf'
  | 'borte'
  | 'band'
  | 'spitze'
  | 'applikation'
  | 'verschluss'
  | 'einlage'
  | 'naehseide'
  | 'zipp'
  | 'sonstiges';

export interface Staffelpreis {
  abMenge: number;
  preis: number;
}

export interface Zutat {
  id: string;
  kollektionId: string;
  art: ZutatArt;
  kuerzel: string;
  /** ausgeschriebener Name, z. B. "PferdeKnopfFarbe" */
  name: string;
  groessen: string[];
  markeIds: string[];
  lieferantId: string | null;
  artikelNr: string;
  staffelpreise: Staffelpreis[];
  mindestmenge: number | null;
  /** wird bei "Neue Kollektion aus der alten" vorgeschlagen */
  dauerbrenner: boolean;
  notiz: string;
}

/** Zutat × Farbe → Farbe beim Lieferanten. Bei Stoffknöpfen zusätzlich der Stoff der Abseite. */
export interface Zutatenfarbe {
  id: string;
  kollektionId: string;
  zutatId: string;
  farbeId: string;
  lieferantenFarbe: string;
  stoffId: string | null;
}

export interface Modell {
  id: string;
  kollektionId: string;
  /** z. B. "010"; leer, wenn das Modell nur einen Namen hat */
  nummer: string;
  name: string;
  bezeichnung: string;
  markeId: string | null;
  /** z. B. Kleider, Jacken */
  gruppe: string;
  /** Meter pro Stück */
  verbrauchHauptstoff: number | null;
  verbrauchBesatz: number | null;
}

export interface Variante {
  id: string;
  kollektionId: string;
  modellId: string;
  hauptRolleId: string | null;
  besatzRolleId: string | null;
  stueckzahl: number | null;
}

/** Änderungsverlauf einer Kollektion: "7.12.: nuss → mokka (3 Stoffe)". */
export interface VerlaufEintrag {
  id: string;
  kollektionId: string;
  /** ISO-Zeitpunkt */
  zeit: string;
  text: string;
}
