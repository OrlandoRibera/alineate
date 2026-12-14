import { Pipe, PipeTransform } from '@angular/core';
import { formatDate } from '@angular/common';

/**
 * Fecha del partido: "2026-12-20" (sin hora) o "2026-12-20T20:00".
 * Siempre en hora local (un "2026-12-20" suelto no debe leerse como UTC).
 */
export function parseWhen(v: string | null | undefined): Date | null {
  if (!v) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(v);
  if (!m) return null;
  return new Date(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0);
}

export function hasTime(v: string | null | undefined): boolean {
  return !!v && /T\d{2}:\d{2}/.test(v);
}

export function datePart(v: string | null | undefined): string {
  return v ? v.slice(0, 10) : '';
}

export function timePart(v: string | null | undefined): string {
  return hasTime(v) ? v!.slice(11, 16) : '';
}

/** Une fecha y hora opcional en el formato guardado */
export function joinWhen(date: string, time: string): string {
  if (!date) return '';
  return time ? `${date}T${time}` : date;
}

const FORMATS = {
  day: ['d', 'd'],
  month: ['MMM', 'MMM'],
  long: ['EEEE · HH:mm', 'EEEE'],
  short: ['EEE HH:mm', 'EEE'],
  line: ['EEE d MMM · HH:mm', 'EEE d MMM'],
  card: ['EEE d MMM, HH:mm', 'EEE d MMM'],
} as const;

export type WhenFormat = keyof typeof FORMATS;

export function formatWhen(v: string | null | undefined, f: WhenFormat = 'line'): string {
  const d = parseWhen(v);
  if (!d) return '';
  return formatDate(d, FORMATS[f][hasTime(v) ? 0 : 1], 'es');
}

/** {{ m.date | when: 'long' }} → "domingo · 20:00" o "domingo" si no hay hora */
@Pipe({ name: 'when', standalone: true })
export class WhenPipe implements PipeTransform {
  transform(v: string | null | undefined, f: WhenFormat = 'line'): string {
    return formatWhen(v, f);
  }
}
