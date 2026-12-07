import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { AppDB } from './db';
import { schnappschussZurueckholen } from './schnappschuesse';

/** Die Datenbank genau so, wie Etappe 0 (Datenversion 1) sie angelegt hat. */
async function etappe0Datenbank(name: string, notiz?: string) {
  const alt = new Dexie(name);
  alt.version(1).stores({ notes: 'id', meta: 'key', handles: 'key' });
  await alt.open();
  if (notiz !== undefined) await alt.table('notes').put({ id: 'notiz', text: notiz, updatedAt: '2026-12-07T21:23:04.926Z' });
  await alt.table('meta').put({ key: 'lastBackupAt', value: '2026-12-07T21:37:58.422Z' });
  alt.close();
}

describe('Umbau der Datenbank im Browser (Etappe 0 → Etappe 1)', () => {
  it('behält die Notiz und die Geräte-Einstellungen', async () => {
    await etappe0Datenbank('umbau-1', 'TEST Notiz aus Etappe 0');
    const database = new AppDB('umbau-1');
    await database.open();

    expect(database.verno).toBe(2);
    expect((await database.notes.get('notiz'))?.text).toBe('TEST Notiz aus Etappe 0');
    expect((await database.meta.get('lastBackupAt'))?.value).toBe('2026-12-07T21:37:58.422Z');
    expect(await database.kollektionen.count()).toBe(0);
    await database.delete();
  });

  it('macht vorher einen Schnappschuss des alten Stands', async () => {
    await etappe0Datenbank('umbau-2', 'TEST Notiz aus Etappe 0');
    const database = new AppDB('umbau-2');
    await database.open();

    const snaps = await database.schnappschuesse.toArray();
    expect(snaps).toHaveLength(1);
    expect(snaps[0].anlass).toContain('Datenversion 2');
    expect(snaps[0].zusammenfassung).toBe('1 Notiz');
    expect(snaps[0].inhalt.format).toBe(1);
    expect(snaps[0].inhalt.data.notes).toHaveLength(1);
    await database.delete();
  });

  it('der Schnappschuss vom Umbau lässt sich zurückholen', async () => {
    await etappe0Datenbank('umbau-3', 'TEST alter Text');
    const database = new AppDB('umbau-3');
    await database.open();
    const [snap] = await database.schnappschuesse.toArray();

    await database.notes.put({ id: 'notiz', text: 'TEST neuer Text', updatedAt: '' });
    await schnappschussZurueckholen(database, snap.id!);
    expect((await database.notes.get('notiz'))?.text).toBe('TEST alter Text');
    await database.delete();
  });

  it('ohne alte Daten gibt es keinen (leeren) Schnappschuss', async () => {
    await etappe0Datenbank('umbau-4');
    const database = new AppDB('umbau-4');
    await database.open();
    expect(await database.schnappschuesse.count()).toBe(0);
    await database.delete();
  });

  it('eine ganz neue Datenbank startet direkt in Version 2', async () => {
    const database = new AppDB('umbau-5');
    await database.open();
    expect(database.verno).toBe(2);
    expect(await database.schnappschuesse.count()).toBe(0);
    await database.delete();
  });
});
