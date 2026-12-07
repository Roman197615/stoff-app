# Stoff-App – Technik-Notizen

Für spätere Etappen (und spätere Claude-Sitzungen). Der fachliche Plan liegt außerhalb des Repositorys.
Stand: **Etappe 0 – Gerüst und Speicherprobe** (v0.0.3).

## Befehle
| Befehl | Wozu |
|---|---|
| `npm install` | Bausteine laden (einmalig) |
| `npm test` | automatische Tests (Vitest, IndexedDB über `fake-indexeddb`) |
| `npm run dev` | Entwickeln mit Live-Neuladen, http://localhost:5173 (ohne Service Worker) |
| `npm run build` | Typprüfung + fertige App nach `dist/` |
| `npm run preview` | fertige App unter http://localhost:4173 (mit Service Worker, installierbar) |
| `npm run make-icons` | App-Symbole neu erzeugen (`scripts/make-icons.mjs`) |
| `App-starten.cmd` | Doppelklick: baut, startet Vorschau, öffnet Chrome |

Ports sind fest (`strictPort`), weil der Browser Daten pro Adresse inkl. Port speichert.

## Aufbau
```
src/
  version.ts          Versionsnummer (aus package.json) + Baudatum, isTestMode()
  db/db.ts            Dexie-Datenbank: Tabellen, DATA_TABLES, meta-Helfer
  db/notes.ts         die eine Notiz von Etappe 0
  backup/format.ts    Sicherungsdatei: Format, Prüfung, Umbau (MIGRATIONS), Einspielen
  backup/autoFile.ts  automatische Sicherungsdatei (File System Access API)
  backup/saveFile.ts  "Daten sichern" als Datei (Speichern-unter-Dialog bzw. Download)
  storage/persist.ts  navigator.storage.persist
  storage/install.ts  "Als App installieren"-Knopf (beforeinstallprompt)
  App.tsx             Oberfläche
public/
  manifest.webmanifest, sw.js, icons/
```

## Regeln für Erweiterungen
- **Neue Tabelle:** in `db/db.ts` eine **neue** `this.version(n+1).stores({...})` ergänzen. Alte `version(...)`-Blöcke nie ändern oder löschen. Datenumbau über `.upgrade(tx => …)`.
- **Nutzerdaten vs. Geräte-Einstellungen:** Nur Tabellen in `DATA_TABLES` kommen in die Sicherung und werden beim Einspielen ersetzt. `meta`/`handles` bleiben gerätebezogen.
- **Format der Sicherungsdatei ändert sich:** `BACKUP_FORMAT` erhöhen, in `MIGRATIONS` eine Regel `alteNummer → alteNummer+1` ergänzen, und einen Test mit einer echten alten Sicherungsdatei (als Datei unter `src/backup/fixtures/`) schreiben. Alte Sicherungen müssen immer lesbar bleiben.
- **Service Worker:** Bei Änderungen an `public/sw.js` den Cache-Namen (`stoff-app-vN`) erhöhen. Seitenaufrufe laufen „erst Netz“, damit Updates sofort ankommen.
- **Keine echten Firmendaten** im Code oder in Tests. Testdaten tragen `TEST` im Namen.
- `base: './'` in `vite.config.ts`: Die App läuft unter jedem Pfad (GitHub Pages-Unterordner, Netlify).

## Bekannte Grenzen (Etappe 0)
- Schnappschüsse vor dem Einspielen kommen in Etappe 1. Bis dahin fragt die App vor dem Ersetzen nach.
- Automatische Sicherungsdatei nur in Chrome/Edge. Der eingebaute Browser der Claude-App kann weder Service Worker noch Datei-Dialoge, dort also nur Oberfläche prüfen.
- Online über GitHub Pages: https://roman197615.github.io/stoff-app/ . Jeder Push auf `main` testet, baut und veröffentlicht (`.github/workflows/pages.yml`).
- Alle Seiten unter `roman197615.github.io` teilen sich einen Browser-Speicher. Datenbank- und Cache-Namen darum eindeutig halten.
