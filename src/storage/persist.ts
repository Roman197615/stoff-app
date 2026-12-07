/**
 * "Speicher dauerhaft: ja/nein"
 *
 * Normalerweise darf ein Browser die Daten einer Webseite wegräumen, wenn
 * der Platz knapp wird. Mit navigator.storage.persist() bittet die App darum,
 * das nicht zu tun. Chrome sagt "ja", sobald die App installiert ist oder oft
 * benutzt wird; ein Dialog erscheint dabei nicht.
 */

export type PersistState = 'yes' | 'no' | 'unsupported';

export async function checkPersisted(): Promise<PersistState> {
  if (!navigator.storage?.persisted) return 'unsupported';
  return (await navigator.storage.persisted()) ? 'yes' : 'no';
}

/** Fragt (still) nach dauerhaftem Speicher und meldet das Ergebnis. */
export async function requestPersist(): Promise<PersistState> {
  if (!navigator.storage?.persist) return 'unsupported';
  if (await navigator.storage.persisted()) return 'yes';
  return (await navigator.storage.persist()) ? 'yes' : 'no';
}
