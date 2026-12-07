import { DATA_TABLES, type AppDB, type DataTableName, type SnapshotContent } from '../db/db';
import { APP_VERSION } from '../version';

/**
 * Sicherungsdatei: Aufbau, Prüfung, Umbau alter Formate, Einspielen.
 *
 * Die Datei ist JSON und sieht so aus:
 *   {
 *     "app": "stoff-app",
 *     "format": 2,                 ← Formatnummer, steigt bei jedem Umbau
 *     "appVersion": "0.1.0",       ← nur zur Info, welche Version gesichert hat
 *     "createdAt": "2026-12-07T…",
 *     "data": { "notes": [ … ], "kollektionen": [ … ], … }   ← je Daten-Tabelle eine Liste
 *
 * Formate:
 *   1 = Etappe 0 (nur "notes")
 *   2 = Etappe 1 (ganzes Datenmodell)
 *   }
 *
 * Versprechen: Jede neue App-Version kann ALLE alten Sicherungen lesen.
 * Dafür gibt es MIGRATIONS: je eine Umbauregel von Format n auf n+1.
 */

export const BACKUP_APP_ID = 'stoff-app';
export const BACKUP_FORMAT = 2;

export type BackupData = Record<string, unknown[]>;

export interface BackupFile extends SnapshotContent {
  app: typeof BACKUP_APP_ID;
  data: BackupData;
}

/** Fehler mit einer Meldung, die man der Nutzerin direkt zeigen kann. */
export class BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupError';
  }
}

/**
 * Umbauregeln: MIGRATIONS[n] macht aus einer Sicherung im Format n eine im
 * Format n+1. Jede Regel bekommt einen Test mit einer echten alten
 * Sicherungsdatei (src/backup/fixtures/). Regeln nie nachträglich ändern und
 * nie auf DATA_TABLES verweisen (die wächst weiter): Tabellennamen fest eintragen.
 */
export type Migration = (backup: BackupFile) => BackupFile;
export const MIGRATIONS: Record<number, Migration> = {
  // Etappe 0 → Etappe 1: die Notiz bleibt, die neuen Bereiche kommen leer dazu.
  1: (b) => ({
    ...b,
    format: 2,
    data: {
      kollektionen: [],
      marken: [],
      lieferanten: [],
      farben: [],
      stoffe: [],
      farbgruppen: [],
      rollen: [],
      zutaten: [],
      zutatenfarben: [],
      modelle: [],
      varianten: [],
      verlauf: [],
      ...b.data,
      notes: b.data.notes ?? [],
    },
  }),
};

/** Liest alle Daten-Tabellen aus und packt sie in eine Sicherung. */
export async function createBackup(database: AppDB, now: Date = new Date()): Promise<BackupFile> {
  const data: BackupData = {};
  await database.transaction('r', [...DATA_TABLES], async () => {
    for (const name of DATA_TABLES) {
      data[name] = await database.table(name).toArray();
    }
  });
  return {
    app: BACKUP_APP_ID,
    format: BACKUP_FORMAT,
    appVersion: APP_VERSION,
    createdAt: now.toISOString(),
    data,
  };
}

export function serializeBackup(backup: BackupFile): string {
  return JSON.stringify(backup, null, 2);
}

/** Dateiname wie "Stoff-App_Sicherung_2027-09-15.json" (lokales Datum). */
export function backupFileName(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `Stoff-App_Sicherung_${y}-${m}-${d}.json`;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Prüft den Text einer Sicherungsdatei und bringt ihn auf das aktuelle Format.
 * Wirft BackupError mit verständlicher Meldung, wenn etwas nicht passt.
 */
export function parseBackup(text: string, migrations: Record<number, Migration> = MIGRATIONS, currentFormat: number = BACKUP_FORMAT): BackupFile {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BackupError('Diese Datei ist keine Sicherung der Stoff-App (kein lesbarer Inhalt).');
  }
  if (!isPlainObject(raw) || raw.app !== BACKUP_APP_ID) {
    throw new BackupError('Diese Datei ist keine Sicherung der Stoff-App.');
  }
  const format = raw.format;
  if (typeof format !== 'number' || !Number.isInteger(format) || format < 1) {
    throw new BackupError('Die Sicherung hat keine gültige Formatnummer.');
  }
  if (format > currentFormat) {
    throw new BackupError(
      `Diese Sicherung stammt aus einer neueren App-Version (Format ${format}). ` +
        'Bitte die App neu laden, damit die neueste Version läuft, und dann nochmal einspielen.',
    );
  }
  if (!isPlainObject(raw.data)) {
    throw new BackupError('Die Sicherung enthält keine Daten.');
  }
  for (const [name, rows] of Object.entries(raw.data)) {
    if (!Array.isArray(rows)) {
      throw new BackupError(`Die Sicherung ist beschädigt (Bereich „${name}“).`);
    }
  }

  for (const [name, rows] of Object.entries(raw.data as BackupData)) {
    if (rows.some((row) => !isPlainObject(row))) {
      throw new BackupError(`Die Sicherung ist beschädigt (Bereich „${name}“).`);
    }
  }

  const backup: BackupFile = {
    app: BACKUP_APP_ID,
    format,
    appVersion: typeof raw.appVersion === 'string' ? raw.appVersion : 'unbekannt',
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
    data: raw.data as BackupData,
  };
  return migrateBackup(backup, migrations, currentFormat);
}

/**
 * Bringt eine Sicherung (oder den Inhalt eines Schnappschusses) Schritt für
 * Schritt auf das aktuelle Format.
 */
export function migrateBackup(
  input: SnapshotContent,
  migrations: Record<number, Migration> = MIGRATIONS,
  currentFormat: number = BACKUP_FORMAT,
): BackupFile {
  if (input.format > currentFormat) {
    throw new BackupError(
      `Dieser Stand stammt aus einer neueren App-Version (Format ${input.format}). ` +
        'Bitte die App neu laden, damit die neueste Version läuft.',
    );
  }
  let backup: BackupFile = { ...input, app: BACKUP_APP_ID };
  while (backup.format < currentFormat) {
    const step = migrations[backup.format];
    if (!step) {
      throw new BackupError(`Für Sicherungen im Format ${backup.format} fehlt eine Umbauregel.`);
    }
    const next = step(backup);
    if (next.format !== backup.format + 1) {
      throw new BackupError(`Die Umbauregel für Format ${backup.format} ist fehlerhaft.`);
    }
    backup = next;
  }
  return backup;
}

/**
 * Ersetzt ALLE Daten-Tabellen durch den Inhalt der Sicherung (kein Mischen).
 * Läuft in einer Transaktion: Geht etwas schief, bleibt alles wie vorher.
 */
export async function restoreBackup(database: AppDB, backup: BackupFile): Promise<void> {
  if (backup.format !== BACKUP_FORMAT) {
    throw new BackupError('Die Sicherung wurde nicht auf das aktuelle Format gebracht.');
  }
  await database.transaction('rw', [...DATA_TABLES], async () => {
    for (const name of DATA_TABLES) {
      const table = database.table(name as DataTableName);
      await table.clear();
      const rows = backup.data[name] ?? [];
      if (rows.length > 0) await table.bulkPut(rows);
    }
  });
}

/** Kurzform für die Knöpfe: Text einer Datei prüfen, umbauen, einspielen. */
export async function importBackupText(database: AppDB, text: string): Promise<BackupFile> {
  const backup = parseBackup(text);
  await restoreBackup(database, backup);
  return backup;
}
