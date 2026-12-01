/** Local calendar dates as YYYY-MM-DD (never UTC, so late dinners stay on the right day). */
export function isoDate(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseDate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function shiftDate(s: string, days: number): string {
  const d = parseDate(s);
  d.setDate(d.getDate() + days);
  return isoDate(d);
}

export function lastNDays(end: string, n: number): string[] {
  return Array.from({ length: n }, (_, i) => shiftDate(end, i - (n - 1)));
}

export function prettyDate(s: string): { weekday: string; long: string; relative?: string } {
  const d = parseDate(s);
  const today = isoDate();
  const relative = s === today ? 'Today' : s === shiftDate(today, -1) ? 'Yesterday' : s === shiftDate(today, 1) ? 'Tomorrow' : undefined;
  return {
    weekday: d.toLocaleDateString(undefined, { weekday: 'long' }),
    long: d.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }),
    relative,
  };
}

export function shortWeekday(s: string): string {
  return parseDate(s).toLocaleDateString(undefined, { weekday: 'narrow' });
}
