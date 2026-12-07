import { useEffect, useState } from 'react';

import type { ComboboxGroup } from './components/ui/combobox-filter';
import { fullName } from './food-name';
import { apiKey, useApiQuery } from './lib/query';

type Food = { id: number; name: string; brand: string | null };

const recentKey = apiKey('/api/meals/recent');
// A pause in typing before the stored foods are asked for, so one request answers a word, not each letter.
const typingPause = 250;

/**
 * The suggestions under the food name field (#434): what was eaten lately (the empty box shows these) and the stored
 * foods that match what is typed. `foodIdOf` says whether a name is exactly one stored food, so adding it can link the
 * food and bring its numbers.
 */
export function useFoodSuggestions(typed: string) {
  const [asked, setAsked] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setAsked(typed.trim()), typingPause);
    return () => clearTimeout(timer);
  }, [typed]);

  const recent = useApiQuery<{ items: { name: string }[] }>(recentKey, '/api/meals/recent');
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
  const foodIdOf = (name: string) =>
    foods.find((food) => fullName(food).toLowerCase() === name.trim().toLowerCase())?.id;

  return { groups, recentNames, foodIdOf, searching: asked !== '' && stored.isFetching };
}
