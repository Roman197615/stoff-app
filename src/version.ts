export const APP_VERSION: string = __APP_VERSION__;
export const BUILD_DATE: string = __BUILD_DATE__;

/** Sichtbare Versionszeile, z. B. "v0.0.1 · 7.12.2026". */
export const VERSION_LABEL = `v${APP_VERSION} · ${BUILD_DATE}`;

/**
 * Solange die App nur Testdaten enthält, ist der orange Streifen an.
 * Ab Etappe 1 hängt das an der geöffneten Kollektion ("TEST-Kollektion 99").
 */
export function isTestMode(): boolean {
  return true;
}
