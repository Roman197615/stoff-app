import type { ReactNode } from 'react';
import { EingabeFehler } from '../db/eingabe';
import { BackupError } from '../backup/format';

export type Message = { kind: 'ok' | 'error'; text: string } | null;
export type Melden = (kind: 'ok' | 'error', text: string) => void;

/** Fehler als Satz für die Nutzerin. */
export function fehlerText(err: unknown, wobei: string): string {
  if (err instanceof EingabeFehler || err instanceof BackupError) return err.message;
  return `${wobei} hat nicht geklappt: ${err instanceof Error ? err.message : String(err)}`;
}

export function Feld({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="feld">
      <span className="feld-label">{label}</span>
      {children}
      {hint && <span className="feld-hint">{hint}</span>}
    </label>
  );
}

export function Badge({ kind, children }: { kind?: 'test' | 'muted' | 'accent'; children: ReactNode }) {
  return <span className={`badge ${kind ?? ''}`}>{children}</span>;
}
