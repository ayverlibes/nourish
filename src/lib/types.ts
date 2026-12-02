/** Nutrients for one portion. Energy in kcal, sodium in mg, everything else in grams. */
export interface Nutrients {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar: number;
  sodium: number;
}

export type NutrientKey = keyof Nutrients;

export type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snacks';
export const MEALS: Meal[] = ['breakfast', 'lunch', 'dinner', 'snacks'];

export type FoodSource = 'usda' | 'off' | 'pantry' | 'custom';

/** A food the tracker remembers ("My foods"). Nutrients are for one serving. */
export interface Food {
  id: string;
  name: string;
  brand?: string;
  source: FoodSource;
  /** e.g. "1 cup", "1 bar (40 g)" */
  servingLabel: string;
  /** grams in one serving, when known (lets you log by weight) */
  servingGrams?: number;
  perServing: Nutrients;
  uses: number;
  lastUsed?: string;
  favorite?: boolean;
  updatedAt: number;
  deleted?: boolean;
}

/** One line in the food log. Nutrients are the total for the amount eaten (a snapshot). */
export interface Entry {
  id: string;
  date: string; // YYYY-MM-DD
  meal: Meal;
  foodId?: string;
  name: string;
  amountLabel: string; // e.g. "1.5 × 1 cup" or "150 g"
  qty: number;
  unit: 'serving' | 'g';
  /** order within its meal, once you've moved it (otherwise the time it was logged) */
  position?: number;
  nutrients: Nutrients;
  createdAt: number;
  updatedAt: number;
  deleted?: boolean;
}

/** Energy burned on one day, from Apple Health (via Shortcut) or typed in. */
export interface HealthDay {
  date: string;
  resting?: number;
  active?: number;
  steps?: number;
  source: 'shortcut' | 'manual';
  updatedAt: number;
}

export interface Profile {
  sex?: 'female' | 'male';
  age?: number;
  heightCm?: number;
  weightKg?: number;
}

/**
 * How "calories left" is worked out:
 *  projected — projected total burn (Apple Health) − target deficit − eaten
 *  goal      — fixed calorie goal + active energy − eaten
 */
export type BudgetMode = 'projected' | 'goal';

export interface Settings {
  targets: Nutrients;
  profile: Profile;
  budget?: BudgetMode;
  /** kcal a day to eat under what you burn (0 = maintain) */
  deficit?: number;
  /** set once the sugar limit has been moved from the old 50 g default to 36 g */
  sugar36?: boolean;
  updatedAt: number;
}

/** Everything that is saved (locally and to GitHub). */
export interface TrackerData {
  version: 1;
  settings: Settings;
  foods: Food[];
  entries: Entry[];
  health: HealthDay[];
}

export interface FoodCandidate {
  key: string;
  name: string;
  brand?: string;
  source: FoodSource;
  servingLabel: string;
  servingGrams?: number;
  perServing: Nutrients;
}
