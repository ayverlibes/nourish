import type { FoodCandidate, Nutrients } from './types';

/**
 * A small built-in list of everyday foods (rounded USDA FoodData Central reference values), so
 * search and "fill the gaps" work instantly and offline. Anything else comes from the live
 * USDA / Open Food Facts search.
 */
type Row = [name: string, serving: string, grams: number, kcal: number, protein: number, carbs: number, fat: number, fiber: number, sugar: number, sodium: number, tags?: string];

const ROWS: Row[] = [
  ['Egg, large', '1 egg', 50, 72, 6.3, 0.4, 4.8, 0, 0.2, 71, 'protein'],
  ['Greek yogurt, plain nonfat', '1 cup (170 g)', 170, 100, 17, 6, 0.7, 0, 6, 61, 'protein'],
  ['Cottage cheese, 2%', '½ cup', 113, 92, 12, 5, 2.6, 0, 4.6, 348, 'protein'],
  ['Chicken breast, cooked', '100 g', 100, 165, 31, 0, 3.6, 0, 0, 74, 'protein'],
  ['Salmon, cooked', '100 g', 100, 206, 22, 0, 12, 0, 0, 61, 'protein'],
  ['Shrimp, cooked', '100 g', 100, 99, 24, 0.2, 0.3, 0, 0, 111, 'protein'],
  ['Tuna, canned in water', '100 g', 100, 116, 25.5, 0, 0.8, 0, 0, 338, 'protein'],
  ['Ground beef 90% lean, cooked', '100 g', 100, 217, 26, 0, 11.7, 0, 0, 72, 'protein'],
  ['Tofu, firm', '100 g', 100, 144, 17, 2.8, 8.7, 2.3, 0.6, 14, 'protein fiber'],
  ['Edamame, shelled', '½ cup', 78, 94, 9.2, 6.9, 4, 4, 1.7, 5, 'protein fiber'],
  ['Whey protein powder', '1 scoop (30 g)', 30, 120, 24, 3, 1.5, 0, 2, 50, 'protein'],
  ['Cheddar cheese', '1 oz', 28, 114, 7, 0.4, 9.4, 0, 0.1, 176],
  ['Milk, 2%', '1 cup', 244, 122, 8.1, 11.7, 4.8, 0, 12.3, 115],
  ['Lentils, cooked', '1 cup', 198, 230, 18, 40, 0.8, 15.6, 3.6, 4, 'protein fiber'],
  ['Black beans, cooked', '½ cup', 86, 114, 7.6, 20, 0.5, 7.5, 0.3, 1, 'fiber'],
  ['Chickpeas, cooked', '½ cup', 82, 134, 7.3, 22.5, 2.1, 6.2, 3.9, 6, 'fiber'],
  ['Hummus', '2 tbsp', 30, 50, 2.4, 4.3, 2.9, 1.8, 0.1, 115, 'fiber'],
  ['Rolled oats, dry', '½ cup', 40, 150, 5, 27, 2.5, 4, 0.4, 2, 'fiber'],
  ['Quinoa, cooked', '1 cup', 185, 222, 8.1, 39, 3.6, 5.2, 1.6, 13, 'fiber'],
  ['Brown rice, cooked', '1 cup', 195, 218, 5, 46, 1.6, 3.5, 0.7, 10],
  ['White rice, cooked', '1 cup', 158, 205, 4.3, 45, 0.4, 0.6, 0, 2],
  ['Whole wheat bread', '1 slice', 32, 81, 4, 14, 1.1, 1.9, 1.4, 146],
  ['Sweet potato, baked', '1 medium', 114, 103, 2.3, 24, 0.2, 3.8, 7.4, 41, 'fiber'],
  ['Banana', '1 medium', 118, 105, 1.3, 27, 0.4, 3.1, 14.4, 1],
  ['Apple', '1 medium', 182, 95, 0.5, 25, 0.3, 4.4, 18.9, 2, 'fiber'],
  ['Orange', '1 medium', 131, 62, 1.2, 15.4, 0.2, 3.1, 12.2, 0],
  ['Kiwi', '1 fruit', 69, 42, 0.8, 10, 0.4, 2.1, 6.2, 2],
  ['Raspberries', '1 cup', 123, 64, 1.5, 14.7, 0.8, 8, 5.4, 1, 'fiber'],
  ['Blueberries', '1 cup', 148, 84, 1.1, 21, 0.5, 3.6, 14.7, 1],
  ['Avocado', '½ fruit', 100, 160, 2, 8.5, 14.7, 6.7, 0.7, 7, 'fiber'],
  ['Broccoli, cooked', '1 cup', 156, 55, 3.7, 11.2, 0.6, 5.1, 2.2, 64, 'fiber'],
  ['Spinach, raw', '2 cups', 60, 14, 1.7, 2.2, 0.2, 1.3, 0.3, 47],
  ['Carrot, raw', '1 medium', 61, 25, 0.6, 5.8, 0.1, 1.7, 2.9, 42],
  ['Almonds', '1 oz (23 nuts)', 28, 164, 6, 6.1, 14.2, 3.5, 1.2, 0, 'fiber'],
  ['Pumpkin seeds', '1 oz', 28, 163, 8.5, 4.2, 13.9, 1.8, 0.4, 2, 'protein'],
  ['Chia seeds', '1 tbsp', 12, 58, 2, 5, 3.7, 4.1, 0, 2, 'fiber'],
  ['Peanut butter', '2 tbsp', 32, 190, 7, 8, 16, 2, 3, 140],
  ['Olive oil', '1 tbsp', 14, 119, 0, 0, 13.5, 0, 0, 0],
];

function toNutrients(r: Row): Nutrients {
  return { kcal: r[3], protein: r[4], carbs: r[5], fat: r[6], fiber: r[7], sugar: r[8], sodium: r[9] };
}

export const PANTRY: (FoodCandidate & { tags: string })[] = ROWS.map((r) => ({
  key: `pantry:${r[0]}`,
  name: r[0],
  source: 'pantry',
  servingLabel: r[1],
  servingGrams: r[2],
  perServing: toNutrients(r),
  tags: r[10] ?? '',
}));

export function searchPantry(q: string): FoodCandidate[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return PANTRY.filter((f) => words.every((w) => f.name.toLowerCase().includes(w)));
}
