/** Hilfen für Eingaben aus Formularen. */

/** Fehler mit einer Meldung, die man der Nutzerin direkt zeigen kann. */
export class EingabeFehler extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EingabeFehler';
  }
}

/** Neue, zufällige Kennung für einen Datensatz. */
export function newId(): string {
  return crypto.randomUUID();
}

/**
 * Liest eine Zahl so, wie man sie tippt: "300", "1,5", "1.5", "1.234,5", " 12 ".
 * Leer → null. Nicht lesbar → NaN.
 */
export function parseZahl(text: string): number | null {
  let t = text.trim().replace(/\s/g, '').replace(/[%€m]+$/i, '');
  if (t === '') return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(t)) return NaN;
  return Number(t);
}

/** Zahl für die Anzeige: "1,5", "300", "1.234,5". null → "". */
export function formatZahl(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '';
  return n.toLocaleString('de-AT', { maximumFractionDigits: 2 });
}

/** Vergleichsschlüssel für Namen: ohne Leerzeichen am Rand, ohne Groß/Klein. */
export function vergleichsName(text: string): string {
  return text.trim().toLocaleLowerCase('de');
}
