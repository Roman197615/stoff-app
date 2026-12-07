import { describe, expect, it } from 'vitest';
import { formatZahl, parseZahl } from './eingabe';
import { zusammenfassung } from './zusammenfassung';

describe('Zahlen eintippen', () => {
  it('liest Zahlen so, wie man sie tippt', () => {
    expect(parseZahl('300')).toBe(300);
    expect(parseZahl(' 1,5 ')).toBe(1.5);
    expect(parseZahl('1.5')).toBe(1.5);
    expect(parseZahl('1.234,5')).toBe(1234.5);
    expect(parseZahl('300 m')).toBe(300);
    expect(parseZahl('30 %')).toBe(30);
    expect(parseZahl('12,50 €')).toBe(12.5);
  });

  it('leer heißt "nichts eingetragen", Unsinn heißt "keine Zahl"', () => {
    expect(parseZahl('')).toBeNull();
    expect(parseZahl('   ')).toBeNull();
    expect(parseZahl('dreihundert')).toBeNaN();
    expect(parseZahl('1,5,5')).toBeNaN();
  });

  it('zeigt Zahlen mit Komma', () => {
    expect(formatZahl(1.5)).toBe('1,5');
    expect(formatZahl(300)).toBe('300');
    expect(formatZahl(null)).toBe('');
  });
});

describe('Zusammenfassung eines Datenstands', () => {
  it('zählt, was drin ist, Einzahl und Mehrzahl', () => {
    expect(zusammenfassung({ kollektionen: [{}, {}], lieferanten: [{}], verlauf: [{}, {}, {}] })).toBe('2 Kollektionen · 1 Lieferant');
    expect(zusammenfassung({ notes: [] })).toBe('leer');
  });
});
