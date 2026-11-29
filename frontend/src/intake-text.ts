// Caffeine (mg) counters of a day (#325). The server decides how much one tap adds. Water is a daily level (#371).
export const intakeKinds = ['coffee', 'tea', 'energy', 'other_caffeine'] as const;
export type IntakeKind = (typeof intakeKinds)[number];

export type IntakeDay = {
  date: string;
  kinds: Record<IntakeKind, { count: number; amount: number }>;
  caffeineMg: number;
};

export const intakeLabels: Record<IntakeKind, string> = {
  coffee: 'Coffee',
  tea: 'Tea',
  energy: 'Energy drink',
  other_caffeine: 'Other caffeine',
};

/** Every kind counts in mg of caffeine. */
export const amountText = (amount: number) => `${amount.toLocaleString('en-US')} mg`;

/** The one-line total under the counters. */
export const intakeSummary = (day: IntakeDay) => `Caffeine ${amountText(day.caffeineMg)}`;
