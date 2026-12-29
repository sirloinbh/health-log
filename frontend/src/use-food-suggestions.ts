import { useEffect, useState } from 'react';

import type { ComboboxGroup } from './components/ui/combobox-filter';
import { fullName } from './food-name';
import { apiKey, useApiQuery } from './lib/query';

type Food = { id: number; name: string; brand: string | null; isJunk: boolean };
/** A recently eaten item, with the junk food mark of its newest entry. */
export type RecentItem = { name: string; isJunk: boolean };

/** The part of an add request that says what was eaten. */
export type NamedItem = { foodId: number } | { name: string; isJunk?: boolean };

/** A recent item added again, as the same kind of food as last time. */
export const againItem = ({ name, isJunk }: RecentItem): NamedItem => ({
  name,
  ...(isJunk ? { isJunk } : {}),
});

const recentKey = apiKey('/api/meals/recent');
// A pause in typing before the stored foods are asked for, so one request answers a word, not each letter.
const typingPause = 250;

/**
 * The suggestions under the food name field (#434): what was eaten lately (the empty box shows these) and the stored
 * foods that match what is typed. `matchOf` says what is known of a name: whether it is exactly one stored food, and
 * whether it counts as junk food.
 */
export function useFoodSuggestions(typed: string) {
  const [asked, setAsked] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setAsked(typed.trim()), typingPause);
    return () => clearTimeout(timer);
  }, [typed]);

  const recent = useApiQuery<{ items: RecentItem[] }>(recentKey, '/api/meals/recent');
  const stored = useApiQuery<{ foods: Food[] }>(
    apiKey('/api/foods', asked),
    `/api/foods?q=${encodeURIComponent(asked)}`,
    { enabled: asked !== '' },
  );

  const foods = asked === '' ? [] : (stored.data?.foods ?? []);
  const recentNames = (recent.data?.items ?? []).map(({ name }) => name);
  const foodNames = foods.map(fullName);
  const groups: ComboboxGroup[] = [
    { label: 'Recently eaten', options: recentNames },
    { label: 'Stored foods', options: foodNames.filter((name) => !recentNames.includes(name)) },
  ];
  const matchOf = (name: string) => {
    const wanted = name.trim().toLowerCase();
    const food = foods.find((item) => fullName(item).toLowerCase() === wanted);
    const last = recent.data?.items.find((item) => item.name.toLowerCase() === wanted);
    return { stored: food !== undefined, isJunk: Boolean(food?.isJunk || last?.isJunk), food };
  };
  /**
   * What to send to add a typed name: a name that is exactly one stored food adds that food, with its numbers and its
   * mark. An item last eaten as junk food whose stored food is not marked goes by name with the mark; the server still
   * finds the food's numbers (#535).
   */
  const itemOf = (name: string): NamedItem => {
    const { food, isJunk } = matchOf(name);
    if (food && (food.isJunk || !isJunk)) return { foodId: food.id };
    return { name: name.trim(), ...(isJunk ? { isJunk } : {}) };
  };

  return { groups, recentNames, matchOf, itemOf, searching: asked !== '' && stored.isFetching };
}
