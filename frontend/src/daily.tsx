import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useBlocker, useNavigate, useParams } from 'react-router';

import { BodyCard } from './body';
import { ChecksCard } from './checks';
import { Reveal } from './components/motion/reveal';
import { addDays } from './components/period-nav/periods';
import { Button } from './components/ui/button';
import { Notice } from './components/ui/notice';
import { UnsavedChangesDialog } from './components/unsaved-changes/unsaved-changes-dialog';
import { useUnsavedChanges } from './components/unsaved-changes/use-unsaved-changes';
import { cardIds } from './daily-card-ids';
import { dailyRangeText, formatDate, inDailyRange, isValidDate } from './daily-date';
import { DailyNav } from './daily-nav';
import { DaySummaryBlock } from './daily-summary';
import { useDaySwipe } from './daily-swipe';
import { GoalsCard } from './goals';
import { type Health, healthText } from './health';
import { IntakeCard } from './intake';
import { MealCard } from './meals';
import { RemindersCard } from './reminders';
import { SymptomsCard } from './symptoms';
import { UnsavedFormsContext, useUnsavedForms } from './unsaved-forms';
import { VisitsCard } from './visit-card';
import { WorkoutsCard } from './workouts';

// A place the day summary can scroll to and focus; the card inside keeps its own code.
function CardAnchor({ id, children }: { id: string; children: ReactNode }) {
  return (
    <div id={id} tabIndex={-1} className="scroll-mt-20 outline-none">
      {children}
    </div>
  );
}

function DailyHeader({ description }: { description?: string }) {
  return (
    <header className="flex flex-col gap-2">
      <h1 id="page-title">Daily record</h1>
      {description ? (
        <p aria-live="polite" className="text-body text-muted-foreground">
          {description}
        </p>
      ) : null}
    </header>
  );
}

// "Today" comes from the server, which counts it in the service time zone.
// The server's today is always within the daily range until 2100, when latestDate needs moving.
export function TodayRedirect({ basePath, health }: { basePath: string; health: Health }) {
  if (health.state === 'ok') return <Navigate to={`${basePath}/${health.today}`} replace />;
  return (
    <section aria-labelledby="page-title" className="flex flex-col gap-6">
      <DailyHeader />
      <Notice
        notice={{ kind: health.state === 'error' ? 'error' : 'status', text: healthText(health) }}
      />
    </section>
  );
}

export function DailyPage({ basePath, health }: { basePath: string; health: Health }) {
  const { date = '' } = useParams();
  const navigate = useNavigate();
  // The last today the server gave: one failed check must not take today's cards away (#48).
  const [lastToday, setLastToday] = useState<string | null>(null);
  if (health.state === 'ok' && health.today !== lastToday) setLastToday(health.today);
  // Which way the last move went, so the day slides in from that side. It is kept while the
  // page re-renders on the same day, so the animation does not start again.
  const [shown, setShown] = useState({
    date,
    motion: 'fade' as 'fade' | 'slide-start' | 'slide-end',
  });
  if (shown.date !== date) {
    setShown({ date, motion: date > shown.date ? 'slide-end' : 'slide-start' });
  }
  // Every card starts again on another day, so its unsaved input would be lost (#534).
  const { unsaved, report } = useUnsavedForms();
  const { guard, dialogProps } = useUnsavedChanges({ dirty: unsaved });
  // Every way out of the day goes through the router: links, the menu, the search, Back and Forward (#563).
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      unsaved && currentLocation.pathname !== nextLocation.pathname,
  );
  useEffect(() => {
    if (blocker.state === 'blocked') guard(() => blocker.proceed());
  }, [blocker, guard]);
  const page = useRef<HTMLElement>(null);
  const keepEditing = () => {
    // A day picked in the calendar is gone with it, and Back has no control, so focus goes to the page instead.
    const opener = dialogProps.returnFocusRef.current;
    if (!opener?.isConnected || opener === document.body)
      dialogProps.returnFocusRef.current = page.current;
    dialogProps.onKeepEditing();
    blocker.reset?.();
  };
  const swipe = useDaySwipe((step) => {
    // Not asked about: a sideways move of the thumb while answering is rarely meant as a swipe.
    if (unsaved) return;
    const to = addDays(date, step);
    if (inDailyRange(to)) void navigate(`${basePath}/${to}`);
  });

  if (!isValidDate(date) || !inDailyRange(date)) {
    return (
      <section aria-labelledby="page-title" className="flex flex-col gap-6">
        <DailyHeader />
        <Notice
          notice={{
            kind: 'error',
            text: isValidDate(date) ? `${dailyRangeText}: ${date}` : `Not a real date: ${date}`,
          }}
        />
        <Button asChild variant="outline" className="self-start">
          <Link to={basePath}>Go to today's record</Link>
        </Button>
      </section>
    );
  }

  const today = health.state === 'ok' ? health.today : null;
  return (
    <section
      ref={page}
      tabIndex={-1}
      aria-labelledby="page-title"
      className="flex flex-col gap-6 outline-none"
    >
      <DailyHeader description={formatDate(date)} />
      {health.state === 'error' ? (
        <Notice notice={{ kind: 'error', text: health.message }} />
      ) : null}
      <DailyNav date={date} today={today} basePath={basePath} unsaved={unsaved} />
      <UnsavedChangesDialog {...dialogProps} onKeepEditing={keepEditing} />
      <DaySummaryBlock key={`summary-${date}`} date={date} />
      {/* An explicit column: an implicit one grows with its content, past the edge of a phone. */}
      <Reveal
        key={date}
        variant={shown.date === date ? shown.motion : 'fade'}
        {...swipe}
        className="grid grid-cols-1 gap-4 md:grid-cols-2"
      >
        <UnsavedFormsContext value={report}>
          {/* Coming days are counted from the real today, so only today's page shows them (#48). */}
          {lastToday === date ? <RemindersCard key={`reminders-${date}`} /> : null}
          <CardAnchor id={cardIds.meals}>
            <MealCard key={`meal-${date}`} date={date} />
          </CardAnchor>
          <CardAnchor id={cardIds.body}>
            <BodyCard key={`body-${date}`} date={date} />
          </CardAnchor>
          <IntakeCard key={`intake-${date}`} date={date} />
          <CardAnchor id={cardIds.check}>
            <ChecksCard key={`checks-${date}`} date={date} />
          </CardAnchor>
          <GoalsCard key={`goals-${date}`} date={date} />
          <SymptomsCard key={`symptoms-${date}`} date={date} />
          <VisitsCard key={`visits-${date}`} date={date} />
          <WorkoutsCard key={`workouts-${date}`} date={date} />
        </UnsavedFormsContext>
      </Reveal>
    </section>
  );
}
