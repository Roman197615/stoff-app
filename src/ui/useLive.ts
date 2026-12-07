import { liveQuery } from 'dexie';
import { useEffect, useState } from 'react';

/**
 * Liest Daten aus der Datenbank und hält sie aktuell: Ändert sich etwas
 * (auch durch Einspielen einer Sicherung), bekommt die Anzeige den neuen Stand.
 */
export function useLive<T>(query: () => Promise<T>, deps: unknown[], initial: T): T {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    const sub = liveQuery(query).subscribe({
      next: setValue,
      error: (err) => console.error('Daten lesen:', err),
    });
    return () => sub.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return value;
}
