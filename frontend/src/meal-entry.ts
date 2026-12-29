export const nutrients = [
  { key: 'calories', label: 'Calories', unit: 'kcal' },
  { key: 'carbs', label: 'Carbs', unit: 'g' },
  { key: 'protein', label: 'Protein', unit: 'g' },
  { key: 'fat', label: 'Fat', unit: 'g' },
  { key: 'sugars', label: 'Sugars', unit: 'g' },
  { key: 'sodium', label: 'Sodium', unit: 'mg' },
] as const;

export type NutrientKey = (typeof nutrients)[number]['key'];

export type Entry = Record<NutrientKey, number | null> & {
  id: number;
  name: string;
  brand: string | null;
  servings: number;
  servingSize: number | null;
  servingUnit: string | null;
  /** The mark when it was recorded; changing the food later leaves it as it was. */
  isJunk: boolean;
  /** Where the numbers came from: null when not estimated (a stored food, or an older item). */
  estimate: 'pending' | 'estimated' | 'failed' | 'manual' | null;
};

/** What a change of an item sends: only what changed, the numbers per serving. */
export type EntryEdit = Partial<
  Record<NutrientKey, number | null> & { servings: number; isJunk: boolean }
>;
