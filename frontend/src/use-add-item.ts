import { useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useRef, useState } from 'react';

import { apiKey, useApiQuery } from './lib/query';
import { errorText } from './lib/use-notice';
import { hasTwoDecimalsAtMost, parseAmount, unreadableAmount } from './number-input';

// #427: the form state, validation and requests of the meal's add-item form, without markup.
const recentKey = apiKey('/api/meals/recent');

export function useAddItem({
  adding,
  onAdd,
}: {
  adding: boolean;
  onAdd: (body: object) => Promise<boolean>;
}) {
  const client = useQueryClient();
  const recent = useApiQuery<{ items: { name: string }[] }>(recentKey, '/api/meals/recent');
  const [name, setName] = useState('');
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
    const saved = await send(trimmed, amount, isJunk);
    if (saved) {
      // Anything typed while waiting is the next item, not this one.
      setName((current) => (current === name ? '' : current));
      setIsJunk(false);
      field.current?.focus();
    }
  };

  return {
    recent,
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
