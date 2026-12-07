import { useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useRef, useState } from 'react';

import { apiKey, useApiQuery } from './lib/query';
import { errorText } from './lib/use-notice';
import { hasTwoDecimalsAtMost, parseAmount, unreadableAmount } from './number-input';
import { useFoodSuggestions } from './use-food-suggestions';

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
  const recent = useApiQuery<{ items: { name: string }[] }>(recentKey, '/api/meals/recent');
  const [name, setName] = useState('');
  const suggestions = useFoodSuggestions(name);
  const [servings, setServings] = useState('1');
  const [isJunk, setIsJunk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);

  const send = async (itemName: string, amount: number, junk: boolean) => {
    setError(null);
    try {
      const added = await onAdd({
        name: itemName,
        servings: amount,
        ...(junk ? { isJunk: true } : {}),
      });
      if (added) void client.invalidateQueries({ queryKey: recentKey, exact: true });
      return added;
    } catch (cause) {
      setError(errorText(cause));
      return false;
    }
  };

  const sendFood = async (foodId: number, amount: number) => {
    setError(null);
    try {
      const added = await onAdd({ foodId, servings: amount });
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
    // A name that is exactly one stored food adds that food, with its numbers and its junk mark.
    const foodId = suggestions.foodIdOf(trimmed);
    const saved =
      foodId === undefined ? await send(trimmed, amount, isJunk) : await sendFood(foodId, amount);
    if (saved) {
      // Anything typed while waiting is the next item, not this one.
      setName((current) => (current === name ? '' : current));
      setIsJunk(false);
      setServings('1');
      field.current?.focus();
      onSaved?.();
    }
  };

  return {
    recent,
    suggestions,
    storedFood: suggestions.foodIdOf(name) !== undefined,
    name,
    setName,
    servings,
    setServings,
    isJunk,
    setIsJunk,
    error,
    field,
    send,
    submit,
  };
}
