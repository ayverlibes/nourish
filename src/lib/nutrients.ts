import type { Entry, HealthDay, NutrientKey, Nutrients, Profile } from './types';

export const ZERO: Nutrients = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sugar: 0, sodium: 0 };

export const KEYS: NutrientKey[] = ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium'];

export const LABEL: Record<NutrientKey, string> = {
  kcal: 'Calories',
  protein: 'Protein',
  carbs: 'Carbs',
  fat: 'Fat',
  fiber: 'Fiber',
  sugar: 'Sugar',
  sodium: 'Sodium',
};

export const UNIT: Record<NutrientKey, string> = {
  kcal: 'kcal',
  protein: 'g',
  carbs: 'g',
  fat: 'g',
  fiber: 'g',
  sugar: 'g',
  sodium: 'mg',
};

/** Sugar and sodium are limits (stay under); the rest are goals (reach). */
export const IS_LIMIT: Record<NutrientKey, boolean> = {
  kcal: false,
  protein: false,
  carbs: false,
  fat: false,
  fiber: false,
  sugar: true,
  sodium: true,
};

export const DEFAULT_TARGETS: Nutrients = {
  kcal: 2000,
  protein: 110,
  carbs: 220,
  fat: 70,
  fiber: 28,
  sugar: 36, // American Heart Association: no more than 36 g of added sugar a day
  sodium: 2300,
};

export function add(a: Nutrients, b: Nutrients): Nutrients {
  const out = { ...ZERO };
  for (const k of KEYS) out[k] = (a[k] || 0) + (b[k] || 0);
  return out;
}

export function scale(n: Nutrients, f: number): Nutrients {
  const out = { ...ZERO };
  for (const k of KEYS) out[k] = (n[k] || 0) * f;
  return out;
}

export function sum(list: Nutrients[]): Nutrients {
  return list.reduce(add, { ...ZERO });
}

export function totalFor(entries: Entry[]): Nutrients {
  return sum(entries.map((e) => e.nutrients));
}

export function round(n: number, digits = 0): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

/** Display value: whole numbers for kcal/sodium, one decimal below 10 g. */
export function fmt(n: number, key: NutrientKey = 'protein'): string {
  if (key === 'kcal' || key === 'sodium') return Math.round(n).toLocaleString();
  return n < 10 && n % 1 !== 0 ? n.toFixed(1).replace(/\.0$/, '') : Math.round(n).toLocaleString();
}

/** Calories from each macro (4/4/9), for the split bar. */
export function macroSplit(n: Nutrients) {
  const p = n.protein * 4;
  const c = n.carbs * 4;
  const f = n.fat * 9;
  const t = p + c + f || 1;
  return { protein: p / t, carbs: c / t, fat: f / t };
}

/** Mifflin–St Jeor resting energy, used when Apple Health hasn't sent a value for the day. */
export function estimateResting(p: Profile): number | undefined {
  if (!p.weightKg || !p.heightCm || !p.age || !p.sex) return undefined;
  const base = 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age;
  return Math.round(base + (p.sex === 'male' ? 5 : -161));
}

export interface Burn {
  resting?: number;
  active?: number;
  total?: number;
  restingEstimated: boolean;
}

export function burnFor(day: HealthDay | undefined, profile: Profile): Burn {
  const est = estimateResting(profile);
  const resting = day?.resting ?? est;
  const active = day?.active;
  const total = resting != null || active != null ? (resting ?? 0) + (active ?? 0) : undefined;
  return { resting, active, total, restingEstimated: day?.resting == null && est != null };
}
