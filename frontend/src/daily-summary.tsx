import { Streak } from './components/achievement/streak';
import { RetryButton } from './components/load-state/load-state';
import { SetupChecklist, type SetupStep } from './components/onboarding/setup-checklist';
import { SuccessCheckmark } from './components/success/success-checkmark';
import { Notice } from './components/ui/notice';
import { SkeletonText } from './components/ui/skeleton';
import { cardIds } from './daily-card-ids';
import { apiKey, useApiQuery } from './lib/query';
import { errorText } from './lib/use-notice';
import { useReducedMotion } from './lib/use-reduced-motion';

type DaySummary = {
  date: string;
  records: { meals: boolean; body: boolean; check: boolean; sleep: boolean };
  done: number;
  total: number;
  streak: number;
};

const summaryPath = '/api/day-summary';

const steps = [
  { id: 'meals', label: 'Meals', description: 'What you ate', card: cardIds.meals },
  { id: 'body', label: 'Body', description: 'Weight or blood pressure', card: cardIds.body },
  {
    id: 'check',
    label: 'Daily check',
    description: 'Diet, water, habits or mood',
    card: cardIds.check,
  },
  {
    id: 'sleep',
    label: 'Sleep',
    description: 'How you slept, in the daily check',
    card: cardIds.check,
  },
] as const;

function goTo(id: string, reduced: boolean) {
  const card = document.getElementById(id);
  if (!card) return;
  card.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  card.focus({ preventScroll: true });
}

function streakNote(summary: DaySummary) {
  if (summary.done === summary.total) return 'Every record of this day is in.';
  if (summary.streak > 0) return 'Finish this day to keep it going.';
  return 'Finish a day to start one.';
}

/**
 * What the day has so far (#435): the four records as a checklist with links to their cards, and the days in a row with
 * all four. A save that changes a record marks it old (lib/query-writes), so it follows the cards without a reload.
 */
export function DaySummaryBlock({ date }: { date: string }) {
  const reduced = useReducedMotion();
  const summary = useApiQuery<DaySummary>(apiKey(summaryPath, date), `${summaryPath}/${date}`);

  // A failed refresh keeps the checklist that is already on screen (#550).
  const data = summary.data;
  if (!data) {
    return summary.isError ? (
      <div className="flex flex-col items-start gap-3">
        <Notice notice={{ kind: 'error', text: errorText(summary.error) }} />
        <RetryButton
          pending={summary.isFetching}
          onRetry={() => void summary.refetch({ cancelRefetch: false })}
        />
      </div>
    ) : (
      <div role="status" aria-busy="true" aria-label="Loading what this day has">
        <SkeletonText />
      </div>
    );
  }

  const complete = data.done === data.total;
  return (
    <div data-slot="day-summary" className="flex flex-col gap-4 md:flex-row md:items-start">
      <div className="flex-1">
        <SetupChecklist
          title={`${data.done} of ${data.total} records for this day`}
          doneMessage="All four records of this day are in."
          steps={steps.map((step): SetupStep => ({
            id: step.id,
            label: step.label,
            description: step.description,
            done: data.records[step.id],
            action: { label: 'Go to card', onClick: () => goTo(step.card, reduced) },
          }))}
        />
      </div>
      <div className="flex items-center gap-3 rounded-lg border bg-card p-4 md:w-72">
        {complete ? <SuccessCheckmark label="All records of this day are in" size={40} /> : null}
        <Streak count={data.streak} note={streakNote(data)} />
      </div>
    </div>
  );
}
