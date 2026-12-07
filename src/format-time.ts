/** "7.12.2026, 18:32" aus einem ISO-Zeitpunkt; leer, wenn nichts da ist. */
export function formatDateTime(iso: string | undefined | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const time = d.toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' });
  return `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}, ${time}`;
}
