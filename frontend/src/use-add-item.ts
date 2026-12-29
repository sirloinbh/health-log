import { useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useRef, useState } from 'react';

import { apiKey, useApiQuery } from './lib/query';
import { errorText } from './lib/use-notice';
import { hasTwoDecimalsAtMost, parseAmount, unreadableAmount } from './number-input';
import { type NamedItem, type RecentItem, useFoodSuggestions } from './use-food-suggestions';

// #427: the form state, validation and requests of the meal's add-item form, without markup.
const recentKey = apiKey('/api/meals/recent');

export function useAddItem({
  adding,
  onAdd,
  onSaved,
}: {
  adding: boolean;
  onAdd: (body: object) => Promise<boolean>;
  /** Called after an item was recorded from the form (not from a recent item's button). */
  onSaved?: () => void;
}) {
  const client = useQueryClient();
  const recent = useApiQuery<{ items: RecentItem[] }>(recentKey, '/api/meals/recent');
  const [name, setName] = useState('');
  const suggestions = useFoodSuggestions(name);
  const [servings, setServings] = useState('1');
  // Null until the person ticks or clears the box; until then it shows what is known of the name (#535).
  const [junkChoice, setJunkChoice] = useState<boolean | null>(null);
  const known = suggestions.matchOf(name);
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);

  const send = async (item: NamedItem, amount: number) => {
    setError(null);
    try {
      const added = await onAdd({ ...item, servings: amount });
      if (added) void client.invalidateQueries({ queryKey: recentKey, exact: true });
      return added;
    } catch (cause) {
      setError(errorText(cause));
      return false;
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (adding) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Enter what you ate');
      return;
    }
    const amount = parseAmount(servings);
    if (amount === undefined) return setError(unreadableAmount('Amount'));
    if (amount === null || !(amount > 0)) return setError('The amount must be greater than 0');
    if (!hasTwoDecimalsAtMost(amount))
      return setError('The amount can have at most 2 decimal places');
    const saved = await send(
      known.stored || junkChoice === null
        ? suggestions.itemOf(trimmed)
        : { name: trimmed, isJunk: junkChoice },
      amount,
    );
    if (saved) {
      // Anything typed while waiting is the next item, not this one.
      setName((current) => (current === name ? '' : current));
      setJunkChoice(null);
      setServings('1');
      field.current?.focus();
      onSaved?.();
    }
  };

  return {
    recent,
    suggestions,
    storedFood: known.stored,
    name,
    setName,
    servings,
    setServings,
    isJunk: known.stored ? known.isJunk : (junkChoice ?? known.isJunk),
    setIsJunk: setJunkChoice,
    error,
    field,
    send,
    submit,
  };
}
