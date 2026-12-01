import { isoDate } from './dates';
import type { HealthDay } from './types';

/**
 * Apple Health has no web API, so an iPhone Shortcut reads the day's Resting and Active Energy
 * and opens this page with them in the address, e.g.
 *   …/calories/#health?date=2026-12-01&resting=1580&active=432&steps=9120
 * The page saves the numbers and tidies the address.
 */
export function readHealthFromUrl(): Omit<HealthDay, 'updatedAt'> | null {
  const hash = location.hash.replace(/^#/, '');
  if (!hash.startsWith('health')) return null;
  const params = new URLSearchParams(hash.slice(hash.indexOf('?') + 1));
  const n = (k: string) => {
    const raw = params.get(k);
    if (raw == null || raw === '') return undefined;
    // Shortcuts may send "1,540", "1.540", "1 540 kcal" or "1540,5" depending on the phone's region
    let t = raw.replace(/[^\d.,]/g, '');
    t = t.replace(/[.,](?=\d{3}(\D|$))/g, ''); // thousands separators
    const v = parseFloat(t.replace(',', '.'));
    return Number.isFinite(v) ? Math.round(v) : undefined;
  };
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.get('date') ?? '') ? params.get('date')! : isoDate();
  history.replaceState(null, '', location.pathname + location.search);
  const day = { date, resting: n('resting'), active: n('active'), steps: n('steps'), source: 'shortcut' as const };
  return day.resting == null && day.active == null ? null : day;
}

export function shortcutUrl(): string {
  return `${location.origin}${location.pathname}#health?date=[date]&resting=[resting]&active=[active]&steps=[steps]`;
}
