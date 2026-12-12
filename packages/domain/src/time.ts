/** Deterministic UTC time helpers. No ambient clock access. */

export const MINUTE_MS = 60_000;
export const HOUR_MS = 3_600_000;

export function parseISO(iso: string): number {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) throw new Error(`invalid ISO timestamp: ${iso}`);
  return ms;
}

export function toISO(ms: number): string {
  return new Date(ms).toISOString();
}

export function addMinutes(iso: string, minutes: number): string {
  return toISO(parseISO(iso) + minutes * MINUTE_MS);
}

export function addHours(iso: string, hours: number): string {
  return toISO(parseISO(iso) + hours * HOUR_MS);
}

export function diffMinutes(from: string, to: string): number {
  return (parseISO(to) - parseISO(from)) / MINUTE_MS;
}

export function diffHours(from: string, to: string): number {
  return diffMinutes(from, to) / 60;
}

export function minISO(a: string, b: string): string {
  return parseISO(a) <= parseISO(b) ? a : b;
}

export function maxISO(a: string, b: string): string {
  return parseISO(a) >= parseISO(b) ? a : b;
}

export function sortISO(values: string[], direction: 'asc' | 'desc' = 'asc'): string[] {
  return [...values].sort((a, b) => (direction === 'asc' ? parseISO(a) - parseISO(b) : parseISO(b) - parseISO(a)));
}

export function isBefore(a: string, b: string): boolean {
  return parseISO(a) < parseISO(b);
}

export function isBeforeOrEqual(a: string, b: string): boolean {
  return parseISO(a) <= parseISO(b);
}

export function isWithin(iso: string, start: string, end: string): boolean {
  return parseISO(iso) >= parseISO(start) && parseISO(iso) <= parseISO(end);
}

export function overlaps(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return parseISO(aStart) < parseISO(bEnd) && parseISO(bStart) < parseISO(aEnd);
}

export function minuteOfDay(iso: string): number {
  const d = new Date(parseISO(iso));
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}
