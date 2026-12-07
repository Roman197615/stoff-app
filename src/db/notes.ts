import type { AppDB, Note } from './db';

/** Etappe 0 hat genau eine Notiz. */
export const MAIN_NOTE_ID = 'notiz';

export async function loadNote(database: AppDB): Promise<Note | undefined> {
  return database.notes.get(MAIN_NOTE_ID);
}

export async function saveNote(database: AppDB, text: string, now: Date = new Date()): Promise<Note> {
  const note: Note = { id: MAIN_NOTE_ID, text, updatedAt: now.toISOString() };
  await database.notes.put(note);
  return note;
}
