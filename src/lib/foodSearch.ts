import { ZERO, round, scale } from './nutrients';
import type { FoodCandidate, Nutrients } from './types';

/**
 * Live nutrition lookups, straight from the browser (both services allow it):
 *  - USDA FoodData Central: whole foods and US branded products. Works with the shared DEMO_KEY
 *    (rate-limited); a free personal key from api.data.gov/signup lifts the limit.
 *  - Open Food Facts: packaged products worldwide, no key needed.
 */

export const USDA_KEY_STORAGE = 'nourish:usda-key';

export function usdaKey(): string {
  try {
    return localStorage.getItem(USDA_KEY_STORAGE) || 'DEMO_KEY';
  } catch {
    return 'DEMO_KEY';
  }
}

interface UsdaNutrient {
  nutrientId?: number;
  nutrientNumber?: string;
  nutrientName?: string;
  unitName?: string;
  value?: number;
}

interface UsdaFood {
  fdcId: number;
  description: string;
  dataType?: string;
  brandOwner?: string;
  brandName?: string;
  servingSize?: number;
  servingSizeUnit?: string;
  householdServingFullText?: string;
  foodNutrients?: UsdaNutrient[];
}

// FoodData Central nutrient ids (with legacy nutrient numbers as a fallback)
const USDA_IDS: Record<keyof Nutrients, { ids: number[]; numbers: string[] }> = {
  kcal: { ids: [1008, 2047, 2048], numbers: ['208', '957', '958'] },
  protein: { ids: [1003], numbers: ['203'] },
  carbs: { ids: [1005], numbers: ['205'] },
  fat: { ids: [1004], numbers: ['204'] },
  fiber: { ids: [1079], numbers: ['291'] },
  sugar: { ids: [2000, 1063], numbers: ['269', '269.3'] },
  sodium: { ids: [1093], numbers: ['307'] },
};

function usdaValue(list: UsdaNutrient[], key: keyof Nutrients): number {
  const { ids, numbers } = USDA_IDS[key];
  for (const id of ids) {
    const hit = list.find((n) => n.nutrientId === id && n.value != null);
    if (hit) {
      // energy sometimes comes in kJ
      if (key === 'kcal' && hit.unitName?.toUpperCase() === 'KJ') return (hit.value ?? 0) / 4.184;
      return hit.value ?? 0;
    }
  }
  for (const num of numbers) {
    const hit = list.find((n) => n.nutrientNumber === num && n.value != null);
    if (hit) return hit.value ?? 0;
  }
  return 0;
}

function titleCase(s: string): string {
  // USDA branded names are often ALL CAPS
  if (s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

function fromUsda(f: UsdaFood): FoodCandidate | null {
  const list = f.foodNutrients ?? [];
  const per100 = { ...ZERO };
  for (const k of Object.keys(per100) as (keyof Nutrients)[]) per100[k] = usdaValue(list, k);
  if (!per100.kcal && !per100.protein && !per100.carbs && !per100.fat) return null;

  // Search results are per 100 g; branded items also tell us their serving size
  const unit = (f.servingSizeUnit || '').toLowerCase();
  const servingGrams = f.servingSize && (unit === 'g' || unit === 'grm' || unit === 'ml' || unit === 'mlt') ? f.servingSize : undefined;
  const grams = servingGrams ?? 100;
  const servingLabel = servingGrams
    ? `${f.householdServingFullText ? `${f.householdServingFullText.toLowerCase()} ` : ''}(${round(servingGrams)} g)`.trim()
    : '100 g';

  return {
    key: `usda:${f.fdcId}`,
    name: titleCase(f.description),
    brand: f.brandName ? titleCase(f.brandName) : f.brandOwner ? titleCase(f.brandOwner) : undefined,
    source: 'usda',
    servingLabel,
    servingGrams: grams,
    perServing: roundAll(scale(per100, grams / 100)),
  };
}

function roundAll(n: Nutrients): Nutrients {
  const out = { ...n };
  for (const k of Object.keys(out) as (keyof Nutrients)[]) out[k] = round(out[k], k === 'kcal' || k === 'sodium' ? 0 : 1);
  return out;
}

export async function searchUsda(query: string, signal?: AbortSignal): Promise<FoodCandidate[]> {
  const params = new URLSearchParams({
    api_key: usdaKey(),
    query,
    pageSize: '25',
    dataType: 'Foundation,SR Legacy,Branded,Survey (FNDDS)',
  });
  const res = await fetch(`https://api.nal.usda.gov/fdc/v1/foods/search?${params}`, { signal });
  if (res.status === 429) throw new Error('USDA rate limit reached — add your free API key in Settings');
  if (!res.ok) throw new Error(`USDA search failed (${res.status})`);
  const data = (await res.json()) as { foods?: UsdaFood[] };
  const out: FoodCandidate[] = [];
  const seen = new Set<string>();
  for (const f of data.foods ?? []) {
    const c = fromUsda(f);
    if (!c) continue;
    const dedupe = `${c.name}|${c.brand ?? ''}`.toLowerCase();
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    out.push(c);
  }
  return out;
}

interface OffProduct {
  code?: string;
  product_name?: string;
  brands?: string;
  serving_size?: string;
  serving_quantity?: number | string;
  nutriments?: Record<string, number | string | undefined>;
}

function num(v: unknown): number {
  const n = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) ? n : 0;
}

function fromOff(p: OffProduct): FoodCandidate | null {
  const n = p.nutriments ?? {};
  if (!p.product_name) return null;
  let kcal = num(n['energy-kcal_100g']);
  if (!kcal && n['energy_100g']) kcal = num(n['energy_100g']) / 4.184; // kJ
  const per100: Nutrients = {
    kcal,
    protein: num(n['proteins_100g']),
    carbs: num(n['carbohydrates_100g']),
    fat: num(n['fat_100g']),
    fiber: num(n['fiber_100g']),
    sugar: num(n['sugars_100g']),
    sodium: num(n['sodium_100g']) * 1000, // g → mg
  };
  if (!per100.kcal && !per100.protein) return null;
  const sq = num(p.serving_quantity);
  const grams = sq > 0 ? sq : 100;
  return {
    key: `off:${p.code ?? p.product_name}`,
    name: p.product_name.trim(),
    brand: p.brands?.split(',')[0]?.trim() || undefined,
    source: 'off',
    servingLabel: sq > 0 ? (p.serving_size || `${grams} g`) : '100 g',
    servingGrams: grams,
    perServing: roundAll(scale(per100, grams / 100)),
  };
}

export async function searchOff(query: string, signal?: AbortSignal): Promise<FoodCandidate[]> {
  const params = new URLSearchParams({
    search_terms: query,
    search_simple: '1',
    action: 'process',
    json: '1',
    page_size: '20',
    fields: 'code,product_name,brands,serving_size,serving_quantity,nutriments',
  });
  const res = await fetch(`https://world.openfoodfacts.org/cgi/search.pl?${params}`, { signal });
  if (!res.ok) throw new Error(`Open Food Facts search failed (${res.status})`);
  const data = (await res.json()) as { products?: OffProduct[] };
  return (data.products ?? []).map(fromOff).filter((c): c is FoodCandidate => !!c);
}
