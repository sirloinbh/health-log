import { useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { Link } from 'react-router';

import { BusyButton } from './components/busy-button/busy-button';
import { Button } from './components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';
import { Label } from './components/ui/label';
import { Notice } from './components/ui/notice';
import { SkeletonText } from './components/ui/skeleton';
import { Spinner } from './components/ui/spinner';
import { formatDate } from './daily-date';
import { FoodNameField } from './food-name-field';
import { type Health, healthText } from './health';
import { AddIcon } from './lib/icons';
import { apiKey, useApiQuery } from './lib/query';
import { errorText } from './lib/use-notice';
import { useFoodSuggestions } from './use-food-suggestions';
import { useMealAdd } from './use-meal-add';

const recentKey = apiKey('/api/meals/recent');

/** Recently eaten items, each one tap to add one serving to today's list (#329, #375). */
function QuickMeal({ date, dailyPath }: { date: string; dailyPath: string }) {
  const { add, adding } = useMealAdd(date);
  const client = useQueryClient();
  const recent = useApiQuery<{ items: { name: string }[] }>(recentKey, '/api/meals/recent');
  const [waiting, setWaiting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const suggestions = useFoodSuggestions(typed);

  /** Adds one serving; resolves to whether it was recorded, so the field can clear. */
  const addItem = async (name: string, foodId?: number) => {
    if (adding) return false;
    setError(null);
    setWaiting(name);
    try {
      // A name that is exactly one stored food adds that food, with its numbers.
      const added = await add(
        foodId === undefined ? { servings: 1, name } : { servings: 1, foodId },
      );
      if (added) await client.invalidateQueries({ queryKey: recentKey, exact: true });
      return added;
    } catch (cause) {
      setError(errorText(cause));
      return false;
    } finally {
      setWaiting(null);
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = typed.trim();
    if (!name) {
      setError('Enter what you ate');
      return;
    }
    // Anything typed while waiting is the next item, not this one.
    if (await addItem(name, suggestions.foodIdOf(name)))
      setTyped((current) => (current === typed ? '' : current));
  };

  const items = recent.data?.items;
  return (
    <Card>
      <CardHeader>
        <CardTitle asHeading="h2">What I ate</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-2">
          <Label htmlFor="quick-item">What did you eat?</Label>
          <div className="flex gap-2">
            <div className="flex-1">
              <FoodNameField
                id="quick-item"
                value={typed}
                onValueChange={setTyped}
                suggestions={suggestions}
              />
            </div>
            <BusyButton type="submit" size="lg" busy={adding}>
              Add
            </BusyButton>
          </div>
        </form>
        {recent.isError && !items ? (
          <>
            <Notice
              notice={{
                kind: 'error',
                text: `Could not load recently eaten items: ${errorText(recent.error)}`,
              }}
            />
            <Button
              variant="outline"
              size="lg"
              className="self-start"
              onClick={() => void recent.refetch({ cancelRefetch: false })}
            >
              Try again
            </Button>
          </>
        ) : null}
        {!items && !recent.isError ? (
          <div role="status" aria-busy="true" aria-label="Loading recent items">
            <SkeletonText lines={3} />
          </div>
        ) : null}
        {items && items.length === 0 ? (
          <p className="text-body-sm break-keep text-muted-foreground">
            Nothing eaten yet. Type an item above, or add one on the{' '}
            <Link to={`${dailyPath}/${date}`}>daily record</Link>; it shows here afterwards.
          </p>
        ) : null}
        {items?.length ? (
          <ul aria-label="Recent items" className="flex flex-col gap-2">
            {items.map(({ name }) => (
              <li key={name}>
                <BusyButton
                  variant="outline"
                  size="lg"
                  className="h-auto min-h-14 w-full justify-between gap-3 py-2 text-left whitespace-normal"
                  busy={adding}
                  aria-busy={waiting === name || undefined}
                  aria-label={`Add ${name}`}
                  onClick={() => void addItem(name)}
                >
                  <span className="wrap-anywhere">{name}</span>
                  {waiting === name ? (
                    <Spinner size="sm" label="Recording" />
                  ) : (
                    <AddIcon aria-hidden />
                  )}
                </BusyButton>
              </li>
            ))}
          </ul>
        ) : null}
        <Notice notice={error ? { kind: 'error', text: error } : undefined} />
      </CardContent>
    </Card>
  );
}

/** A meal in a few taps, for today, on a phone (#329). */
export function QuickEntryPage({ health, dailyPath }: { health: Health; dailyPath: string }) {
  // The last today the server gave: one failed check must not take the buttons away.
  const [lastToday, setLastToday] = useState<string | null>(null);
  if (health.state === 'ok' && health.today && health.today !== lastToday)
    setLastToday(health.today);
  const today = health.state === 'ok' && health.today ? health.today : lastToday;

  return (
    <section aria-labelledby="page-title" className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 id="page-title">Quick entry</h1>
        {today ? (
          <p aria-live="polite" className="text-body text-muted-foreground">
            {formatDate(today)}
          </p>
        ) : null}
      </header>
      {health.state === 'error' || !today ? (
        <Notice
          notice={{
            kind: health.state === 'error' ? 'error' : 'status',
            text: healthText(health),
          }}
        />
      ) : null}
      {today ? (
        <div key={today} className="flex flex-col gap-6">
          <QuickMeal date={today} dailyPath={dailyPath} />
        </div>
      ) : null}
    </section>
  );
}
