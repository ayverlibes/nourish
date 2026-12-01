import { KEYS, LABEL, UNIT, fmt } from './nutrients';
import { PANTRY } from './pantry';
import type { Food, FoodCandidate, NutrientKey, Nutrients } from './types';

export interface Gap {
  key: NutrientKey;
  remaining: number;
  /** 0..1 share of the target still missing */
  share: number;
}

/** Goal nutrients still short of target (limits like sugar and sodium are never "gaps"). */
export function findGaps(eaten: Nutrients, targets: Nutrients): Gap[] {
  return (['protein', 'fiber', 'carbs', 'fat'] as NutrientKey[])
    .map((key) => {
      const remaining = Math.max(0, targets[key] - eaten[key]);
      return { key, remaining, share: targets[key] ? remaining / targets[key] : 0 };
    })
    .filter((g) => g.share > 0.15)
    .sort((a, b) => b.share - a.share);
}

export interface Suggestion {
  food: FoodCandidate;
  mine: boolean;
  reason: string;
  score: number;
}

/**
 * Ranks foods by how much of the remaining protein/fiber gap one serving closes, per calorie,
 * without blowing past the calories left. Foods you already eat get a small boost.
 */
export function suggest(eaten: Nutrients, targets: Nutrients, myFoods: Food[], kcalLeft = targets.kcal - eaten.kcal, limit = 4): Suggestion[] {
  const gaps = findGaps(eaten, targets).filter((g) => g.key === 'protein' || g.key === 'fiber');
  if (!gaps.length) return [];

  const pool: { food: FoodCandidate; mine: boolean }[] = [
    ...myFoods.map((f) => ({
      food: { key: f.id, name: f.name, brand: f.brand, source: f.source, servingLabel: f.servingLabel, servingGrams: f.servingGrams, perServing: f.perServing },
      mine: true,
    })),
    ...PANTRY.filter((p) => !myFoods.some((f) => f.id === p.key)).map((p) => ({ food: p as FoodCandidate, mine: false })),
  ];

  const scored = pool.map(({ food, mine }) => {
    const n = food.perServing;
    let fill = 0;
    for (const g of gaps) fill += (Math.min(n[g.key], g.remaining) / (targets[g.key] || 1)) * (0.5 + g.share);
    const kcal = Math.max(n.kcal, 20);
    let score = (fill * 100) / Math.sqrt(kcal);
    if (kcalLeft > 0 && n.kcal > kcalLeft * 1.1) score *= 0.3;
    if (n.sugar > 15 || n.sodium > 600) score *= 0.7;
    if (mine) score *= 1.25;
    const parts = gaps.filter((g) => n[g.key] >= (g.key === 'fiber' ? 2 : 5)).map((g) => `${fmt(n[g.key], g.key)}${UNIT[g.key]} ${LABEL[g.key].toLowerCase()}`);
    return { food, mine, score, reason: parts.length ? `${parts.join(' · ')} for ${fmt(n.kcal, 'kcal')} kcal` : '' };
  });

  return scored
    .filter((s) => s.reason && s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/** Helpful one-liner about the day so far. */
export function dayNote(eaten: Nutrients, targets: Nutrients): string | undefined {
  if (!eaten.kcal) return undefined;
  const over = KEYS.filter((k) => k === 'sugar' || k === 'sodium').filter((k) => eaten[k] > targets[k]);
  if (over.length) return `Over your ${over.map((k) => LABEL[k].toLowerCase()).join(' and ')} limit today.`;
  return undefined;
}
