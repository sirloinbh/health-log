import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { expect, test, vi } from 'vitest';

import { BodyCard } from './body';
import { ChecksCard } from './checks';
import { BusyButton } from './components/busy-button/busy-button';
import { GoalsSettings } from './goals-settings';
import { IntakeCard } from './intake';
import { MealCard } from './meals';
import { SymptomsCard } from './symptoms';
import { findLive, queryLive } from './test/live';
import { renderWithQuery } from './test/query';

// #126: a save that fails must leave the keyboard focus on the button that was pressed, not on
// the page. A disabled button loses focus in a browser, so the button must stay enabled.

const date = '2026-11-04';
const week = { from: '2026-11-02', to: '2026-11-08' };
const month = { from: '2026-11-01', to: '2026-11-30' };
const noRate = { days: 0, yes: 0 };
const noTotal = { value: null, missing: 0 };
const noJunk = { times: 0, days: 0, calories: noTotal };

/** Reads answer at once with an empty day; writes wait until `fail()` answers them with 500. */
const server = (empty: (url: string) => unknown) => {
  const waiting: ((response: Response) => void)[] = [];
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    if ((init?.method ?? 'GET') !== 'GET') {
      return new Promise<Response>((resolve) => waiting.push(resolve));
    }
    return Promise.resolve(new Response(JSON.stringify(empty(url))));
  });
  vi.stubGlobal('fetch', fetchMock);
  const writes = () =>
    fetchMock.mock.calls.filter(([, init]) => (init?.method ?? 'GET') !== 'GET').length;
  const fail = () =>
    waiting
      .splice(0)
      .forEach((resolve) =>
        resolve(new Response(JSON.stringify({ error: 'It is a server error' }), { status: 500 })),
      );
  return { writes, fail };
};

const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const cases: {
  name: string;
  ui: ReactElement;
  empty: (url: string) => unknown;
  /** Fills the form and returns the button to press. */
  fill: () => Promise<HTMLElement>;
}[] = [
  {
    name: 'Body',
    ui: <BodyCard date={date} />,
    empty: (url) => (url.startsWith('/api/body?') ? { records: [] } : { record: null }),
    fill: async () => {
      await screen.findByLabelText('Weight (kg)');
      change('Weight (kg)', '71.5');
      return screen.getByRole('button', { name: 'Save' });
    },
  },
  {
    name: 'Daily check',
    ui: <ChecksCard date={date} />,
    empty: () => ({
      record: null,
      week: {
        ...week,
        diet: noRate,
        water: noRate,
        smoked: noRate,
        drank: noRate,
        sugar: noRate,
        sleep: noRate,
      },
      month: {
        ...month,
        diet: noRate,
        water: noRate,
        smoked: noRate,
        drank: noRate,
        sugar: noRate,
        sleep: noRate,
      },
    }),
    fill: async () => {
      await screen.findByLabelText('Note');
      change('Note', '테스트');
      return screen.getByRole('button', { name: 'Save' });
    },
  },
  {
    name: 'Add what I ate',
    ui: <MealCard date={date} />,
    empty: (url) =>
      url === '/api/meals/recent'
        ? { items: [] }
        : {
            entries: [],
            totals: {
              calories: noTotal,
              carbs: noTotal,
              protein: noTotal,
              fat: noTotal,
              sugars: noTotal,
              sodium: noTotal,
            },
            junk: { week: { ...week, ...noJunk }, month: { ...month, ...noJunk } },
          },
    fill: async () => {
      // The add form is in a panel that opens from the card.
      fireEvent.click(await screen.findByRole('button', { name: 'Add food' }));
      await screen.findByLabelText('What did you eat?');
      change('What did you eat?', '떡볶이');
      return screen.getByRole('button', { name: 'Add' });
    },
  },
  {
    name: 'Set goals',
    ui: <GoalsSettings />,
    empty: () => ({
      today: '2026-11-06',
      week,
      current: { calories: null, protein: null, sober_days: null },
      history: [],
    }),
    fill: async () => {
      const field = await screen.findByLabelText('Daily calorie limit (kcal)');
      change('Daily calorie limit (kcal)', '2200');
      return within(field.closest('form') as HTMLElement).getByRole('button', { name: 'Save' });
    },
  },
];

test.each(cases)(
  '$name: pressing save from the keyboard keeps focus on it while saving and after a failure',
  async ({ ui, empty, fill }) => {
    const { writes, fail } = server(empty);
    renderWithQuery(ui);
    const save = await fill();
    save.focus();
    fireEvent.click(save);

    // Saving: still focusable, marked busy, and a second press sends nothing.
    await waitFor(() => expect(save).toHaveAttribute('aria-disabled', 'true'));
    // The check that matters: jsdom keeps focus on a button that becomes disabled, but a browser
    // drops it to the page, so toHaveFocus alone would pass with the old disabled button.
    expect(save).toBeEnabled();
    expect(save).toHaveFocus();
    fireEvent.click(save);
    expect(writes()).toBe(1);

    fail();
    expect(await findLive('alert')).toHaveTextContent('It is a server error');
    expect(save).not.toHaveAttribute('aria-disabled');
    expect(save).toHaveFocus();

    // Trying again clears the old message, so the same failure appears anew and is read out again.
    fireEvent.click(save);
    await waitFor(() => expect(queryLive('alert')).not.toBeInTheDocument());
    fail();
    expect(await findLive('alert')).toHaveTextContent('It is a server error');
    expect(save).toHaveFocus();
    expect(writes()).toBe(2);
  },
);

test.each(cases)(
  '$name: a submit while the form is saving does not send it again',
  async ({ ui, empty, fill }) => {
    const { writes } = server(empty);
    renderWithQuery(ui);
    const save = await fill();
    fireEvent.click(save);
    await waitFor(() => expect(save).toHaveAttribute('aria-disabled', 'true'));
    // Enter in a field submits the form without pressing the button.
    // `form` also finds a form named by the button's form attribute (the add panel's button is in its footer).
    fireEvent.submit((save as HTMLButtonElement).form as HTMLElement);
    expect(writes()).toBe(1);
  },
);

test('a busy button ignores presses and does not submit its form', () => {
  const pressed = vi.fn();
  const submitted = vi.fn((event: Event) => event.preventDefault());
  const { rerender } = render(
    <form onSubmit={(event) => submitted(event.nativeEvent)}>
      <BusyButton type="submit" busy onClick={pressed}>
        Save
      </BusyButton>
    </form>,
  );
  const button = screen.getByRole('button', { name: /Save/ });
  fireEvent.click(button);
  expect(pressed).not.toHaveBeenCalled();
  expect(submitted).not.toHaveBeenCalled();

  rerender(
    <form onSubmit={(event) => submitted(event.nativeEvent)}>
      <BusyButton type="submit" busy={false} onClick={pressed}>
        Save
      </BusyButton>
    </form>,
  );
  fireEvent.click(button);
  expect(pressed).toHaveBeenCalledOnce();
  expect(submitted).toHaveBeenCalledOnce();
});

// #551: an inline form, a deleted row and a one-tap button must not drop the focus to the page either.

const noTotals = Object.fromEntries(
  ['calories', 'carbs', 'protein', 'fat', 'sugars', 'sodium'].map((key) => [key, noTotal]),
);
const mealDay = {
  entries: [
    {
      id: 1,
      name: 'Ramen',
      brand: null,
      servings: 1,
      servingSize: null,
      servingUnit: null,
      calories: 450,
      carbs: null,
      protein: null,
      fat: null,
      sugars: null,
      sodium: null,
      isJunk: false,
    },
  ],
  totals: noTotals,
  junk: { week: { ...week, ...noJunk }, month: { ...month, ...noJunk } },
};
const symptomDay = { date, notes: [{ id: 1, note: 'made-up ache' }] };
const caffeineDay = (coffee: number) => ({
  date,
  kinds: {
    coffee: { count: coffee, amount: coffee * 95 },
    tea: { count: 0, amount: 0 },
    energy: { count: 0, amount: 0 },
    other_caffeine: { count: 0, amount: 0 },
  },
  caffeineMg: coffee * 95,
});

/** Reads answer with `read`, writes with `written` after a moment, so the busy state is on screen in between. */
const answers = (read: (url: string) => unknown, written: unknown) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'GET') return new Response(JSON.stringify(read(url)));
      await new Promise((resolve) => setTimeout(resolve, 20));
      return new Response(JSON.stringify(written));
    }),
  );
const press = (button: HTMLElement) => {
  button.focus();
  fireEvent.click(button);
};

const inlineForms = [
  {
    name: 'meal item',
    ui: <MealCard date={date} />,
    read: (url: string) => (url === '/api/meals/recent' ? { items: [] } : mealDay),
    written: mealDay,
    edit: 'Edit Ramen',
    form: () => screen.getByRole('form', { name: 'Edit Ramen' }),
    field: 'Amount',
    value: '2',
  },
  {
    name: 'symptom',
    ui: <SymptomsCard date={date} />,
    read: () => symptomDay,
    written: symptomDay,
    edit: 'Edit note: made-up ache',
    form: () => screen.getByLabelText('Edit symptom').closest('form') as HTMLElement,
    field: 'Edit symptom',
    value: 'made-up ache, better',
  },
];

test.each(inlineForms)(
  '$name: closing the edit form returns focus to its Edit button',
  async ({ ui, read, written, edit, form, field, value }) => {
    answers(read, written);
    renderWithQuery(ui);
    const button = await screen.findByRole('button', { name: edit });

    press(button);
    press(within(form()).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(button).toHaveFocus());

    press(button);
    fireEvent.change(within(form()).getByLabelText(field), { target: { value } });
    press(within(form()).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(button).toHaveAttribute('aria-expanded', 'false'));
    await waitFor(() => expect(button).toHaveFocus());
    // A browser cannot focus a disabled button, though jsdom may keep focus on one.
    expect(button).toBeEnabled();
  },
);

test('deleting a symptom moves focus to the card heading', async () => {
  answers(() => symptomDay, { date, notes: [] });
  renderWithQuery(<SymptomsCard date={date} />);
  press(await screen.findByRole('button', { name: 'Delete note: made-up ache' }));
  press(await screen.findByRole('button', { name: 'Delete' }));
  await screen.findByText('No symptoms noted for this day.');
  const heading = screen.getByRole('heading', { name: 'Symptoms' });
  await waitFor(() => expect(heading.parentElement).toHaveFocus());
});

test('a recent item keeps focus while it is added, and a second press adds nothing', async () => {
  answers(
    (url) =>
      url === '/api/meals/recent' ? { items: [{ name: 'Ramen', isJunk: false }] } : mealDay,
    mealDay,
  );
  renderWithQuery(<MealCard date={date} />);
  const chip = await screen.findByRole('button', { name: 'Add Ramen' });
  press(chip);
  await waitFor(() => expect(chip).toHaveAttribute('aria-disabled', 'true'));
  expect(chip).toBeEnabled();
  fireEvent.click(chip);
  await waitFor(() => expect(chip).not.toHaveAttribute('aria-disabled'));
  expect(chip).toHaveFocus();
  const adds = vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === 'POST');
  expect(adds).toHaveLength(1);
});

test('removing the last drink keeps focus on the minus button', async () => {
  answers(() => caffeineDay(1), caffeineDay(0));
  renderWithQuery(<IntakeCard date={date} />);
  const minus = await screen.findByRole('button', { name: 'Remove one coffee' });
  press(minus);
  await waitFor(() => expect(minus).toHaveAttribute('aria-disabled', 'true'));
  expect(minus).toBeEnabled();
  expect(minus).toHaveFocus();
});
