/** Anzeigenamen der Daten-Tabellen (Einzahl, Mehrzahl). */
const LABELS: Record<string, [string, string]> = {
  kollektionen: ['Kollektion', 'Kollektionen'],
  marken: ['Marke', 'Marken'],
  lieferanten: ['Lieferant', 'Lieferanten'],
  farben: ['Farbe', 'Farben'],
  stoffe: ['Stoff', 'Stoffe'],
  farbgruppen: ['Farbgruppe', 'Farbgruppen'],
  rollen: ['Rolle', 'Rollen'],
  zutaten: ['Zutat', 'Zutaten'],
  zutatenfarben: ['Zutatenfarbe', 'Zutatenfarben'],
  modelle: ['Modell', 'Modelle'],
  varianten: ['Variante', 'Varianten'],
  notes: ['Notiz', 'Notizen'],
};

/**
 * Kurzer Überblick über einen Datenstand, z. B. "2 Kollektionen · 1 Lieferant".
 * Der Änderungsverlauf wird nicht mitgezählt.
 */
export function zusammenfassung(data: Record<string, unknown[] | undefined>): string {
  const teile: string[] = [];
  for (const [name, [eins, viele]] of Object.entries(LABELS)) {
    const n = data[name]?.length ?? 0;
    if (n > 0) teile.push(`${n} ${n === 1 ? eins : viele}`);
  }
  return teile.length ? teile.join(' · ') : 'leer';
}
