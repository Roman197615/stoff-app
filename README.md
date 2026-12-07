# Stoff-App – Technik-Notizen

Für spätere Etappen (und spätere Claude-Sitzungen). Der fachliche Plan liegt außerhalb des Repositorys.
Stand: **Etappe 1 – Datenmodell, Kollektionen, Marken, Lieferanten, Schnappschüsse** (v0.1.0, Datenversion 2, Sicherungsformat 2).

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
  version.ts          Versionsnummer (aus package.json) + Baudatum
  db/modell.ts        DAS Datenmodell (alle Typen, Bauplan Abschnitt 2)
  db/db.ts            Dexie-Datenbank: Versionen, Tabellen, DATA_TABLES, KOLLEKTION_TABLES,
                      snapshotInUpgrade, isDataChange, meta-Helfer
  db/kollektionen.ts  Kollektion anlegen/ändern/löschen, Änderungsverlauf, TEST-Streifen
  db/marken.ts        Marken/Linien
  db/lieferanten.ts   Lieferanten, Aufschlagstufen (aufschlagProzent, stufenText)
  db/schnappschuesse.ts  Schnappschüsse (die letzten 10), Einspielen mit Schnappschuss
  db/testdaten.ts     "TEST-Kollektion 99 anlegen"
  db/eingabe.ts       EingabeFehler, newId, parseZahl/formatZahl
  db/zusammenfassung.ts  "2 Kollektionen · 1 Lieferant"
  db/notes.ts         der Notizzettel (aus Etappe 0)
  backup/format.ts    Sicherungsdatei: Format, Prüfung, Umbau (MIGRATIONS, migrateBackup), Einspielen
  backup/fixtures/    echte alte Sicherungsdateien für die Umbau-Tests
  backup/autoFile.ts  automatische Sicherungsdatei (File System Access API)
  backup/saveFile.ts  "Daten sichern" als Datei (Speichern-unter-Dialog bzw. Download)
  storage/persist.ts  navigator.storage.persist
  storage/install.ts  "Als App installieren"-Knopf (beforeinstallprompt)
  App.tsx             Rahmen: Kopf, Kollektionswahl, Reiter (#kollektion, #marken, #lieferanten, #daten),
                      automatische Sicherungsdatei nach jeder Datenänderung (Dexie "storagemutated")
  ui/                 die Seiten; useLive.ts = Daten live aus der Datenbank (Dexie liveQuery)
public/
  manifest.webmanifest, sw.js, icons/
```

## Regeln für Erweiterungen
- **Neue Tabelle / neuer Index:** in `db/db.ts` eine **neue** `this.version(n+1).stores({...})` ergänzen. Alte `version(...)`-Blöcke nie ändern oder löschen. Im `.upgrade(tx => …)` **zuerst** `snapshotInUpgrade(tx, <Daten-Tabellen der alten Version>, <altes Format>, 'Vor dem Umbau auf Datenversion n+1')`, dann umbauen. Test nach dem Muster `db/upgrade.test.ts`.
- **Neues Feld ohne Index:** kein Datenbank-Umbau nötig. Beim Lesen mit Ersatzwert rechnen (`?? ''`), weil ältere Datensätze das Feld nicht haben.
- **Verweise nur über `id`**, nie über Namen/Kürzel (Regel 5). Was an einer Kollektion hängt, trägt `kollektionId` und steht in `KOLLEKTION_TABLES` (Löschen räumt dann automatisch mit auf).
- **Nutzerdaten vs. Geräte-Einstellungen:** Nur Tabellen in `DATA_TABLES` kommen in die Sicherung und werden beim Einspielen ersetzt. `meta`/`handles` bleiben gerätebezogen.
- **Format der Sicherungsdatei ändert sich** (jede neue Daten-Tabelle!): `BACKUP_FORMAT` erhöhen, in `MIGRATIONS` eine Regel `alteNummer → alteNummer+1` ergänzen (Tabellennamen fest eintragen, nicht `DATA_TABLES`), und einen Test mit einer echten alten Sicherungsdatei (als Datei unter `src/backup/fixtures/`, Name ohne „Sicherung“, sonst greift `.gitignore`) schreiben. Alte Sicherungen und alte Schnappschüsse müssen immer lesbar bleiben.
- **Schnappschüsse** (`db/schnappschuesse.ts`) vor jedem Einspielen, Zurückholen, Kollektion-Löschen und (über `snapshotInUpgrade`) vor jedem Datenbank-Umbau. Künftige „große“ Änderungen (Farben zusammenlegen, Import) rufen vorher `schnappschussMachen(db, 'Vor …')` auf.
- **Service Worker:** Bei Änderungen an `public/sw.js` den Cache-Namen (`stoff-app-vN`) erhöhen. Seitenaufrufe laufen „erst Netz“, damit Updates sofort ankommen.
- **Keine echten Firmendaten** im Code oder in Tests. Testdaten tragen `TEST` im Namen.
- `base: './'` in `vite.config.ts`: Die App läuft unter jedem Pfad (GitHub Pages-Unterordner, Netlify).

## Bekannte Grenzen
- Formulare gibt es bisher nur für Kollektion, Marke, Lieferant. Die übrigen Tabellen (Farben, Stoffe, Farbgruppen, Rollen, Zutaten, Zutatenfarben, Modelle, Varianten) sind angelegt und in der Sicherung, aber noch ohne Oberfläche (Etappen 2, 4, 6).
- Die Sicherungsdatei aus v0.1.0 (Format 2) kann eine ältere App (v0.0.x) nicht lesen; sie sagt dann freundlich „neuere App-Version“.
- Automatische Sicherungsdatei nur in Chrome/Edge. Der eingebaute Browser der Claude-App kann weder Service Worker noch Datei-Dialoge, dort also nur Oberfläche prüfen.
- Online über GitHub Pages: https://roman197615.github.io/stoff-app/ . Jeder Push auf `main` testet, baut und veröffentlicht (`.github/workflows/pages.yml`).
- Alle Seiten unter `roman197615.github.io` teilen sich einen Browser-Speicher. Datenbank- und Cache-Namen darum eindeutig halten.
