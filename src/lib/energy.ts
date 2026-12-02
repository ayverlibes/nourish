import { isoDate, lastNDays, shiftDate } from './dates';
import { burnFor, estimateResting, type Burn } from './nutrients';
import type { HealthDay, Settings } from './types';

/** Where the full-day resting number came from. */
export type RestingBasis = 'history' | 'pace' | 'recorded' | 'profile' | 'none';

export interface DayEnergy {
  /** burned so far, as Apple Health reported it (or the profile estimate) */
  burn: Burn;
  /** resting energy for the whole day */
  projectedResting?: number;
  /** projected resting + active so far */
  projectedTotal?: number;
  basis: RestingBasis;
  /** the mode actually used: "projected" needs some idea of resting energy, otherwise the fixed goal is used */
  mode: 'projected' | 'goal';
  /** "What I burn" was chosen, but there's no burn to go on yet (no Apple Health, no profile, nothing typed in) */
  needsBurn: boolean;
  deficit: number;
  /** calories available to eat today */
  budget: number;
  left: number;
  /** the working, e.g. [["projected burn", 2180], ["deficit", -400], ["eaten", -1138]] */
  parts: [label: string, value: number][];
}

/**
 * A full day of resting energy from the week before. Resting energy barely changes day to day, so the
 * highest recent reading is a good stand-in (lower ones are usually days the Shortcut ran early).
 */
function restingBaseline(date: string, health: HealthDay[]): number | undefined {
  const prior = new Set(lastNDays(shiftDate(date, -1), 7));
  const values = health.filter((h) => prior.has(h.date) && h.resting != null).map((h) => h.resting!);
  return values.length ? Math.max(...values) : undefined;
}

/**
 * Calories left = projected total burn − target deficit − eaten.
 * Resting is projected for the whole day (Apple Health's number keeps growing until midnight, so
 * using it raw would make the budget tiny every morning); active only counts once it's been earned.
 */
export function dayEnergy(date: string, health: HealthDay[], settings: Settings, eaten: number, now = new Date()): DayEnergy {
  const day = health.find((h) => h.date === date);
  const burn = burnFor(day, settings.profile);
  const deficit = Math.max(0, settings.deficit ?? 0);

  let projectedResting: number | undefined;
  let basis: RestingBasis = 'none';

  const baseline = restingBaseline(date, health);
  if (baseline != null) {
    projectedResting = baseline;
    basis = 'history';
  } else if (day?.resting != null && date === isoDate(now)) {
    // no history yet: scale today's reading by how far into the day it was taken
    const taken = new Date(day.updatedAt);
    const hours = taken.getHours() + taken.getMinutes() / 60;
    if (isoDate(taken) === date && hours >= 3) {
      // keep it believable: never more than 1.5× the profile estimate, or 3,000 kcal without a profile
      const est = estimateResting(settings.profile);
      const cap = est != null ? est * 1.5 : 3000;
      projectedResting = Math.min((day.resting * 24) / hours, cap);
      basis = 'pace';
    }
  }
  if (projectedResting == null) {
    const est = estimateResting(settings.profile);
    if (est != null) {
      projectedResting = est;
      basis = 'profile';
    }
  }
  // never project less than what's already been burned
  if (day?.resting != null && (projectedResting == null || day.resting > projectedResting)) {
    projectedResting = day.resting;
    basis = basis === 'none' || date !== isoDate(now) ? 'recorded' : basis;
  }

  const active = day?.active ?? 0;
  const projectedTotal = projectedResting != null ? Math.round(projectedResting) + active : undefined;

  if (settings.budget !== 'goal' && projectedTotal != null) {
    const budget = projectedTotal - deficit;
    const parts: [string, number][] = [['projected burn', projectedTotal]];
    if (deficit) parts.push(['deficit', -deficit]);
    parts.push(['eaten', -eaten]);
    return { burn, projectedResting, projectedTotal, basis, mode: 'projected', needsBurn: false, deficit, budget, left: budget - eaten, parts };
  }

  // fixed goal: resting burn is assumed to be inside the goal, so only exercise is added.
  // (Also the stand-in for the week chart and suggestions while "What I burn" has nothing to go on yet.)
  const needsBurn = settings.budget !== 'goal';
  const goal = settings.targets.kcal;
  const parts: [string, number][] = [['goal', goal]];
  if (active) parts.push(['active energy', active]);
  parts.push(['eaten', -eaten]);
  return { burn, projectedResting, projectedTotal, basis, mode: 'goal', needsBurn, deficit, budget: goal + active, left: goal + active - eaten, parts };
}

export const BASIS_NOTE: Record<RestingBasis, string> = {
  history: 'resting energy projected from your past week',
  pace: 'resting energy projected from today’s pace',
  recorded: 'resting energy as recorded',
  profile: 'resting energy estimated from your profile',
  none: '',
};
