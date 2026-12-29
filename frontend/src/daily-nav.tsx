import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { Button } from './components/ui/button';
import { DateField } from './components/ui/date-field';
import { addDays, weekdayOf } from './components/ui/date-fields';
import { QuickDateChips } from './components/ui/quick-date-chips';
import { dailyRangeText, earliestDate, inDailyRange, isValidDate, latestDate } from './daily-date';
import { NextIcon, PreviousIcon } from './lib/icons';

// Typing a year passes through values like 0002-10-31: they stay out of range and change nothing,
// and only a year of four digits is worth a word about the range.
const typedYear = (value: string) => value >= '1000';

const weekdayInitials = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * The previous or next day. At an end of the range it stays the same link, marked disabled and
 * pointing at the day shown, so keyboard focus survives the last step there and the reason can
 * still be read. A different element in its place would drop focus to the page.
 */
function DayLink({
  label,
  to,
  here,
  icon,
}: {
  label: string;
  to: string | null;
  here: string;
  icon: ReactNode;
}) {
  return (
    <Button asChild variant="outline" size="icon">
      <Link
        to={to ?? here}
        aria-label={label}
        aria-disabled={to ? undefined : true}
        aria-description={to ? undefined : dailyRangeText}
        title={to ? undefined : dailyRangeText}
        // Not pointer-events-none: that would also hide the title that says why.
        className={to ? undefined : 'cursor-default opacity-50 hover:bg-background'}
        onClick={to ? undefined : (event) => event.preventDefault()}
      >
        {icon}
      </Link>
    </Button>
  );
}

/** The seven days (Sunday to Saturday) around `date`, as links; the day shown is the current one. */
function WeekStrip({ date, pathOf }: { date: string; pathOf: (value: string) => string }) {
  const start = addDays(date, -weekdayOf(date));
  return (
    <nav aria-label="Days of this week" className="grid grid-cols-7 gap-1">
      {Array.from({ length: 7 }, (_, index) => {
        const day = addDays(start, index);
        const here = day === date;
        const reachable = inDailyRange(day);
        return (
          <Button
            key={day}
            asChild
            size="sm"
            variant={here ? 'default' : 'outline'}
            className="h-auto flex-col gap-0 px-0 py-1"
          >
            <Link
              to={reachable ? pathOf(day) : pathOf(date)}
              aria-current={here ? 'date' : undefined}
              aria-disabled={reachable ? undefined : true}
              onClick={reachable ? undefined : (event) => event.preventDefault()}
              className={reachable ? undefined : 'cursor-default opacity-50'}
            >
              <span className="text-caption">{weekdayInitials[index]}</span>
              <span>{Number(day.slice(8, 10))}</span>
            </Link>
          </Button>
        );
      })}
    </nav>
  );
}

/**
 * Date navigation of the daily page: previous and next day, a date field with a calendar, Today and
 * Yesterday chips and a strip of the week. `today` is the server's today, or null while unknown.
 * While `unsaved`, the page asks before any move to another day (#534, #563).
 */
export function DailyNav({
  date,
  today,
  basePath,
  unsaved,
}: {
  date: string;
  today: string | null;
  basePath: string;
  unsaved: boolean;
}) {
  const navigate = useNavigate();
  const pathOf = (value: string) => `${basePath}/${value}`;
  // The field keeps what was typed until blur: writing a value back while typing makes the browser
  // restart the part being typed, so "12" as a month would become 02.
  const [draft, setDraft] = useState<string | null>(null);
  // Whether the field was left holding a date out of range; typing again drops the word.
  const [leftOutOfRange, setLeftOutOfRange] = useState(false);
  // The page stays mounted from day to day, so a word left for one day must not come back on it.
  const [noticeDate, setNoticeDate] = useState(date);
  if (noticeDate !== date) {
    setNoticeDate(date);
    setLeftOutOfRange(false);
  }
  // Each typed digit can form a valid date; one edit of the field leaves one history entry.
  const editing = useRef(false);

  // Back and forward do not blur the field, so they have to end the edit themselves.
  useEffect(() => {
    const endEdit = () => {
      editing.current = false;
      setDraft(null);
    };
    window.addEventListener('popstate', endEdit);
    return () => window.removeEventListener('popstate', endEdit);
  }, []);

  const outOfRange =
    (draft !== null && isValidDate(draft) && typedYear(draft) && !inDailyRange(draft)) ||
    leftOutOfRange;
  const open = (value: string) => {
    editing.current = false;
    setDraft(null);
    setLeftOutOfRange(false);
    if (value !== date) void navigate(pathOf(value));
  };

  return (
    <>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <DayLink
            label="Previous day"
            to={date > earliestDate ? pathOf(addDays(date, -1)) : null}
            here={pathOf(date)}
            icon={<PreviousIcon aria-hidden />}
          />
          <DateField
            label="Choose date"
            required
            className="w-52 max-[359px]:w-40"
            min={earliestDate}
            max={latestDate}
            today={today ?? undefined}
            value={draft ?? date}
            onBlur={() => {
              // A date out of range left in the field still gets the word about the range.
              if (draft !== null && isValidDate(draft) && !inDailyRange(draft))
                setLeftOutOfRange(true);
              editing.current = false;
              setDraft(null);
            }}
            onValueChange={(value) => {
              setDraft(value);
              setLeftOutOfRange(false);
              if (isValidDate(value) && inDailyRange(value) && value !== date) {
                // The question ends the edit: the field shows the day on screen until it is answered.
                if (unsaved) return open(value);
                void navigate(pathOf(value), { replace: editing.current });
                editing.current = true;
              }
            }}
          />
          <DayLink
            label="Next day"
            to={date < latestDate ? pathOf(addDays(date, 1)) : null}
            here={pathOf(date)}
            icon={<NextIcon aria-hidden />}
          />
        </div>
        {/* The server counts today; until it has answered, no chip guesses from the browser's clock. */}
        {today ? (
          <QuickDateChips
            label="Quick dates"
            presets={['today', 'yesterday']}
            today={today}
            min={earliestDate}
            max={latestDate}
            value={{ from: date, to: date }}
            onPick={(range) => open(range.from)}
          />
        ) : null}
        <WeekStrip date={date} pathOf={pathOf} />
      </div>
      {/* Always in the page: a live region added along with its text may not be read out. */}
      <p aria-live="polite" className="text-body-sm text-destructive empty:hidden">
        {outOfRange ? dailyRangeText : null}
      </p>
    </>
  );
}
