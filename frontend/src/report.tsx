import { keepPreviousData, queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { BedDouble, Cigarette, Flame, Scale, Utensils, Wine } from 'lucide-react';
import type { ReactNode } from 'react';
import { useEffect, useReducer, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';

import { periodsOf } from '../../shared/contract';
import { kcalText } from './calorie-text';
import { BarChart } from './components/chart/chart';
import { KpiCard, type Trend } from './components/kpi-card/kpi-card';
import { Heatmap } from './components/month-calendar/heatmap';
import { Button } from './components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';
import { Notice } from './components/ui/notice';
import { SkeletonText } from './components/ui/skeleton';
import { dailyRangeText, earliestDate, inDailyRange, isValidDate, latestDate } from './daily-date';
import { type Health, healthText } from './health';
import { type RequestError, requestJson } from './lib/api';
import { plural } from './lib/format';
import { ICON_SIZE } from './lib/icons';
import { NextIcon, PreviousIcon } from './lib/icons';
import { apiKey } from './lib/query';
import { errorText, type NoticeValue } from './lib/use-notice';
import { RemindersCard } from './reminders';
import { ConditionAfter } from './report-condition';
import { initialReportFocus, reportFocus } from './report-focus';
import {
  changeText,
  daysText,
  fewNights,
  highCaffeineMg,
  type Period,
  periodWords,
  type Report,
  type ReportSummary,
  shareOf,
  shiftPeriod,
  sleepScore,
  spanLabel,
} from './report-text';
import { SymptomNotes } from './symptom-report';

/** Which way a value moved against the period before; a missing side is "no change". */
const directionOf = (current: number | null, previous: number | null): Trend =>
  current === null || previous === null || current === previous
    ? 'flat'
    : current > previous
      ? 'up'
      : 'down';

function Stat({
  label,
  value,
  change,
  direction,
  sample,
  icon,
  trend,
  trendLabel,
}: {
  label: string;
  value: string;
  change: string | null;
  direction: Trend;
  sample: string;
  icon: ReactNode;
  trend?: number[] | undefined;
  trendLabel?: string | undefined;
}) {
  return (
    <KpiCard
      label={label}
      value={value}
      icon={icon}
      change={change ? { text: change, direction } : undefined}
      trend={trend}
      trendLabel={trendLabel}
      foot={sample}
    />
  );
}

function Stats({
  current,
  previous,
  period,
  days,
}: {
  current: ReportSummary;
  previous: ReportSummary;
  period: Period;
  days: Report['days'];
}) {
  const words = periodWords[period];
  const diet = shareOf(current.diet);
  const sleepGood = shareOf(current.sleepGood);
  const points = (value: number) => `${value}%p`;
  const drinking = shareOf({ days: current.drinking.days, yes: current.drinking.drinkingDays });
  const smoking = shareOf({ days: current.smoking.days, yes: current.smoking.smokingDays });
  const previousSmoking = { days: previous.smoking.days, yes: previous.smoking.smokingDays };
  const previousDrinking = { days: previous.drinking.days, yes: previous.drinking.drinkingDays };
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <Stat
        icon={<Flame className={ICON_SIZE.inline} aria-hidden />}
        trend={days.flatMap((day) => (day.calories === null ? [] : [day.calories]))}
        trendLabel={`Calories by recorded day, ${words.name}`}
        direction={directionOf(current.calories.average, previous.calories.average)}
        label="Average daily calories"
        value={
          current.calories.average === null ? 'No records' : kcalText(current.calories.average)
        }
        sample={
          daysText(current.calories.days) +
          (current.calories.incompleteDays
            ? ` (excludes ${plural(current.calories.incompleteDays, 'day')} with unknown calories)`
            : '')
        }
        change={changeText(
          current.calories.average,
          previous.calories.average,
          previous.calories.days,
          words,
          kcalText,
        )}
      />
      <Stat
        icon={<Wine className={ICON_SIZE.inline} aria-hidden />}
        direction={directionOf(drinking, shareOf(previousDrinking))}
        label="Days with drinking"
        value={
          drinking === null
            ? 'No records'
            : `${plural(current.drinking.drinkingDays, 'day')} (${drinking}%)`
        }
        sample={daysText(current.drinking.days)}
        // Periods with different numbers of recorded days compare by share, not by count.
        change={changeText(
          drinking,
          shareOf(previousDrinking),
          previous.drinking.days,
          words,
          points,
        )}
      />
      <Stat
        icon={<Cigarette className={ICON_SIZE.inline} aria-hidden />}
        direction={directionOf(smoking, shareOf(previousSmoking))}
        label="Days with smoking"
        value={
          smoking === null
            ? 'No records'
            : `${plural(current.smoking.smokingDays, 'day')} (${smoking}%)`
        }
        sample={daysText(current.smoking.days)}
        change={changeText(smoking, shareOf(previousSmoking), previous.smoking.days, words, points)}
      />
      <Stat
        icon={<Utensils className={ICON_SIZE.inline} aria-hidden />}
        direction={directionOf(diet, shareOf(previous.diet))}
        label="Diet kept"
        value={diet === null ? 'No records' : `${diet}%`}
        sample={`${plural(current.diet.days, 'day')} checked · ${current.diet.normal} normal · ${current.diet.overate} overate`}
        change={changeText(diet, shareOf(previous.diet), previous.diet.days, words, points)}
      />
      <Stat
        icon={<BedDouble className={ICON_SIZE.inline} aria-hidden />}
        trend={days.flatMap((day) => (day.sleepLevel === null ? [] : [sleepScore[day.sleepLevel]]))}
        trendLabel={`Sleep check by checked day, ${words.name}`}
        direction={directionOf(sleepGood, shareOf(previous.sleepGood))}
        label="Slept well"
        value={sleepGood === null ? 'No records' : `${sleepGood}%`}
        sample={`${plural(current.sleepGood.days, 'day')} checked · ${current.sleepGood.normal} normal · ${current.sleepGood.short} slept little`}
        change={changeText(
          sleepGood,
          shareOf(previous.sleepGood),
          previous.sleepGood.days,
          words,
          points,
        )}
      />
      <WeightStat days={days} period={period} />
    </div>
  );
}

/** The latest weight of the period with its change from the first weighed day; no card without a weighing. */
function WeightStat({ days, period }: { days: Report['days']; period: Period }) {
  const weights = days.flatMap((day) => (day.weightKg === null ? [] : [day.weightKg]));
  const first = weights[0];
  const last = weights.at(-1);
  if (first === undefined || last === undefined) return null;
  const delta = Math.round((last - first) * 100) / 100;
  return (
    <KpiCard
      label="Weight"
      icon={<Scale className={ICON_SIZE.inline} aria-hidden />}
      value={`${last}`}
      unit="kg"
      change={
        weights.length > 1
          ? {
              text: `${delta > 0 ? '+' : ''}${delta} kg since the first weighing this ${periodWords[period].name}`,
              direction: delta === 0 ? 'flat' : delta > 0 ? 'up' : 'down',
            }
          : undefined
      }
      trend={weights}
      trendLabel={`Weight by weighed day, ${periodWords[period].name}`}
      foot={daysText(weights.length)}
    />
  );
}

type Night = Report['sleepAfterDrinking']['afterDrinking'];
type NightGroup = { label: string; group: Night };

const levelBar = {
  good: 'bg-[#2a78d6] dark:bg-[#3987e5]',
  normal: 'bg-[#f2a65a] dark:bg-[#c9813b]',
  short: 'bg-[#eb6834] dark:bg-[#d95926]',
};

/** How the night after each group of days was judged, with each group's sample. */
function SleepComparison({ title, groups }: { title: string; groups: NightGroup[] }) {
  const thin = groups.some(({ group }) => group.nights < fewNights);
  return (
    <Card>
      <CardHeader>
        <CardTitle asHeading="h2">{title}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <dl className="flex flex-col gap-3">
          {groups.map(({ label, group }) => (
            <div key={label} className="flex flex-col gap-1">
              <dt className="flex flex-wrap justify-between gap-2 text-body-sm">
                <span>{label}</span>
                <span className="text-muted-foreground">
                  Sample: {plural(group.nights, 'night')}
                </span>
              </dt>
              <dd className="flex flex-col gap-1 text-body-sm">
                {group.nights === 0 ? (
                  <span className="text-muted-foreground">No records</span>
                ) : (
                  <>
                    <span className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
                      {(['good', 'normal', 'short'] as const).map((level) => (
                        <span
                          key={level}
                          className={levelBar[level]}
                          style={{ width: `${(group[level] / group.nights) * 100}%` }}
                        />
                      ))}
                    </span>
                    <span>
                      Slept well {group.good} · Normal {group.normal} · Slept little {group.short}
                    </span>
                  </>
                )}
              </dd>
            </div>
          ))}
        </dl>
        {thin ? (
          <p className="text-caption break-keep text-muted-foreground">
            One sample has fewer than {fewNights} nights, so the difference is hard to trust. Check
            again once more records build up.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function SleepAfterDrinking({ report }: { report: Report }) {
  const { afterDrinking, afterNoDrinking } = report.sleepAfterDrinking;
  return (
    <SleepComparison
      title="Drinking and sleep that night"
      groups={[
        { label: 'Nights after drinking', group: afterDrinking },
        { label: 'Nights without drinking', group: afterNoDrinking },
      ]}
    />
  );
}

function SleepAfterCaffeine({ report }: { report: Report }) {
  const { none, low, high } = report.sleepAfterCaffeine;
  return (
    <SleepComparison
      title="Caffeine and sleep that night"
      groups={[
        { label: `Nights after over ${highCaffeineMg} mg`, group: high },
        { label: `Nights after ${highCaffeineMg} mg or less`, group: low },
        { label: 'Nights without caffeine', group: none },
      ]}
    />
  );
}

const dayLabel = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;

/**
 * A calendar heatmap of the sleep checks, for the month and 12 weeks views, so patterns across weeks show. Shade
 * follows the score (0 not checked, 1 slept little, 2 normal, 3 slept well); the legend below says so in words.
 */
function SleepHeatmap({ report }: { report: Report }) {
  const values = Object.fromEntries(
    report.days.flatMap((day) =>
      day.sleepLevel === null ? [] : [[day.date, sleepScore[day.sleepLevel]]],
    ),
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle asHeading="h2">Sleep by day</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <Heatmap
          values={values}
          bands={[1, 2, 3]}
          from={report.current.from}
          to={report.current.to}
          label="Sleep check by day"
          unit="points"
          weekStartsOn={1}
        />
        <p className="text-caption text-muted-foreground">
          0 not checked · 1 slept little · 2 normal · 3 slept well
        </p>
      </CardContent>
    </Card>
  );
}

/** One period's report. Kept in the cache by period and date, so going back to one is instant. */
const reportQuery = (period: Period, date: string) =>
  queryOptions<Report, RequestError>({
    queryKey: apiKey('/api/report', period, date),
    queryFn: ({ signal }) =>
      requestJson<Report>(`/api/report?period=${period}&date=${date}`, { signal }),
  });

const periods: { value: Period; label: string }[] = [
  { value: 'week', label: 'Weekly' },
  { value: 'month', label: 'Monthly' },
  { value: 'weeks12', label: '12 weeks' },
];

/**
 * The dashboard: it picks its period from the address (?period=week|month|weeks12, #350). The old
 * Week and 12 weeks pages redirect here (#384).
 */
export function ReportPage({ health }: { health: Health }) {
  const [params, setParams] = useSearchParams();
  const asPeriod = params.get('period');
  const period: Period = asPeriod === 'month' || asPeriod === 'weeks12' ? asPeriod : 'week';
  const asked = params.get('date');
  // The last date the server gave. One failed health poll must not blank a report already shown.
  const [lastToday, setLastToday] = useState<string | null>(null);
  if (health.state === 'ok' && health.today !== lastToday) setLastToday(health.today);
  const today = health.state === 'ok' ? health.today : lastToday;
  // A date the daily page would not open holds no records: said, as there, instead of an empty
  // report (#130).
  const outOfRange = asked !== null && isValidDate(asked) && !inDailyRange(asked);
  const date = outOfRange ? null : asked && isValidDate(asked) ? asked : today;
  const client = useQueryClient();
  const options = reportQuery(period, date ?? '');
  // Moving to another period keeps the report on screen, dimmed, until the next one arrives: the
  // period row and the button just pressed stay, and so does keyboard focus (#138).
  const query = useQuery({
    ...options,
    enabled: date !== null,
    placeholderData: keepPreviousData,
  });
  // A failed read; hidden while reading again, so a repeated failure is announced anew.
  const notice: NoticeValue | undefined =
    query.isError && !query.isFetching
      ? { kind: 'error', text: errorText(query.error) }
      : undefined;
  // Where focus goes as reports load: one state for what started the load on its way (#212).
  const [focus, dispatch] = useReducer(reportFocus, initialReportFocus);
  // While a retry is on its way its button stays, so keyboard focus is not dropped to the page;
  // once the report is back, focus moves to the period it shows (#128).
  const retrying = focus.running === 'retry';
  // Dimmed while the period shown is not the one asked for, or while a read the person started is on
  // its way (a period cached a while ago is read again). A quiet read on returning to the tab is not.
  const loading = query.isPlaceholderData || (query.isFetching && focus.running !== 'none');
  const span = useRef<HTMLParagraphElement>(null);
  const retryButton = useRef<HTMLButtonElement>(null);

  // Each address asked for is one load; its end decides where focus goes. fetchQuery joins the read
  // the query has just started, or answers at once from a report still fresh in the cache. An answer
  // for a period already left ends nothing: the period change ended that load, and a newer retry
  // may be on its way, whose button must stay.
  useEffect(() => {
    if (!date) return;
    let left = false;
    dispatch({ type: 'load' });
    client.fetchQuery(reportQuery(period, date)).then(
      () => !left && dispatch({ type: 'done', outcome: 'ok' }),
      () => !left && dispatch({ type: 'done', outcome: 'failed' }),
    );
    return () => {
      left = true;
    };
  }, [client, date, period]);

  // The address on screen, for a retry that ends after the person moved on.
  const address = `${period}/${date ?? ''}`;
  const shownAddress = useRef(address);
  useEffect(() => {
    shownAddress.current = address;
  }, [address]);

  const retry = async () => {
    const asked = address;
    dispatch({ type: 'retry' });
    const result = await query.refetch({ cancelRefetch: false });
    // A retry for a period already left ends nothing; the move ended it.
    if (shownAddress.current === asked) {
      dispatch({ type: 'done', outcome: result.isError ? 'failed' : 'ok' });
    }
  };

  // Only focus that a gone button dropped; somewhere the person moved to meanwhile stays.
  useEffect(() => {
    if (!focus.target) return;
    if (document.activeElement === document.body || document.activeElement === null) {
      (focus.target.to === 'span' ? span : retryButton).current?.focus();
    }
  }, [focus.target]);

  // `arrival`: the pressed button goes once the period asked for is shown, so its focus moves to
  // the period then. Any other move drops a focus still waiting from an earlier one.
  const go = (next: { period?: Period; date?: string }, arrival = false) => {
    const nextPeriod = next.period ?? period;
    const nextDate = next.date ?? date ?? '';
    // The same period and date ask for nothing: no load follows to clear the marks set here.
    if (nextPeriod === period && nextDate === (date ?? '')) return;
    dispatch({ type: 'move', arrival });
    setParams({ period: nextPeriod, date: nextDate });
  };

  const words = periodWords[period];
  // The last report, even for the period just left while the next one is on its way. A date out of
  // range shows none.
  const report = date ? query.data : undefined;
  const shown = report && report.period in periodWords ? report : null;

  // The first and last periods holding a day the daily page opens (#130).
  // The period asked for, which the shown one may still trail while it loads (#138).
  const target = date ? periodsOf(date)[period] : null;
  const atStart = target !== null && target.from <= earliestDate;
  const atEnd = target !== null && target.to >= latestDate;

  return (
    <section aria-labelledby="page-title" className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 id="page-title">Dashboard</h1>
        {health.state === 'error' ? (
          <p role="alert" className="text-body-sm text-destructive">
            {healthText(health)}
          </p>
        ) : (
          <p role="status" className="text-caption text-muted-foreground">
            {healthText(health)}
          </p>
        )}
      </header>
      {/* Keyed by the service day, so an open dashboard moves on at midnight (#48). */}
      {today ? <RemindersCard key={today} /> : null}
      <nav aria-label="Choose period" className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Period unit" className="flex gap-2">
          {periods.map(({ value, label }) => (
            <Button
              key={value}
              size="sm"
              variant={period === value ? 'default' : 'outline'}
              aria-pressed={period === value}
              onClick={() => go({ period: value })}
            >
              {label}
            </Button>
          ))}
        </div>
        {shown ? (
          <div className="flex items-center gap-2">
            {/* aria-disabled, not disabled: a disabled button drops the focus of whoever pressed
                it, as the daily page's day links do at the range's ends. */}
            <Button
              variant="outline"
              size="icon"
              aria-label={`Previous ${words.name}`}
              aria-disabled={atStart || undefined}
              aria-description={atStart ? dailyRangeText : undefined}
              title={atStart ? dailyRangeText : undefined}
              className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
              onClick={() => {
                // The previous period may start before the range while holding 2000-01-01, as
                // the week of 1999-12-27 does: that period is asked for by its first day in range.
                if (!atStart && target) {
                  const previous = shiftPeriod(period, target.from, -1);
                  go({ date: previous < earliestDate ? earliestDate : previous });
                }
              }}
            >
              <PreviousIcon aria-hidden />
            </Button>
            <p
              ref={span}
              tabIndex={-1}
              aria-live="polite"
              className="text-body-sm break-keep outline-none"
            >
              {/* A date with its year no longer fits a phone's row: the line breaks only at "–",
                  never inside "Jan 2, 2000". */}
              {spanLabel(shown.current, today).replace(/(?<!–) (?!–)/g, '\u00a0')}
            </p>
            <Button
              variant="outline"
              size="icon"
              aria-label={`Next ${words.name}`}
              aria-disabled={atEnd || undefined}
              aria-description={atEnd ? dailyRangeText : undefined}
              title={atEnd ? dailyRangeText : undefined}
              className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
              onClick={() => {
                if (!atEnd && target) go({ date: shiftPeriod(period, target.from, 1) });
              }}
            >
              <NextIcon aria-hidden />
            </Button>
            {/* Shown by the period on screen, so the button stays, with its focus, while the next
                period loads; it goes once that period arrives. */}
            {today && (today < shown.current.from || today > shown.current.to) ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  // The button goes once this period is shown; its focus moves to the period.
                  go({ date: today }, true);
                }}
              >
                This {words.name}
              </Button>
            ) : null}
          </div>
        ) : null}
      </nav>
      {outOfRange ? (
        <>
          <Notice notice={{ kind: 'error', text: `${dailyRangeText}: ${asked}` }} />
          {today ? (
            <Button
              variant="outline"
              className="self-start"
              onClick={() => {
                // The button goes with the word, which would drop keyboard focus to the page.
                go({ date: today }, true);
              }}
            >
              Go to this {words.name}
            </Button>
          ) : null}
        </>
      ) : null}
      <Notice notice={notice} />
      {(notice || retrying) && date ? (
        <Button
          ref={retryButton}
          variant="outline"
          className="self-start aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
          aria-disabled={retrying || undefined}
          onClick={() => {
            if (!retrying) void retry();
          }}
        >
          Try again
        </Button>
      ) : null}
      {!date && !outOfRange && health.state === 'error' ? (
        <p className="text-body-sm break-keep text-muted-foreground">
          The server's today date is unknown, so the report could not be loaded. It loads again once
          the server connection is back.
        </p>
      ) : null}
      {!shown && !notice && !outOfRange && (date || health.state === 'loading') ? (
        <div role="status" aria-busy="true" aria-label="Loading report">
          <SkeletonText lines={3} />
        </div>
      ) : null}
      {shown ? (
        // The earlier report stays, dimmed and marked busy, until the next one replaces it.
        <div
          aria-busy={loading || undefined}
          className={`flex flex-col gap-6 transition-opacity ${loading ? 'opacity-50' : ''}`}
        >
          <Stats
            current={shown.current}
            previous={shown.previous}
            period={shown.period}
            days={shown.days}
          />
          <Card>
            <CardHeader>
              <CardTitle asHeading="h2">Records by day</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <BarChart
                title="Calories"
                valueLabel="Calories"
                data={shown.days.map((day) => ({ label: dayLabel(day.date), value: day.calories }))}
                format={kcalText}
                band={
                  shown.calorieGoal === null
                    ? undefined
                    : { from: 0, to: shown.calorieGoal, label: 'Calorie goal (at most)' }
                }
                showTable
              />
            </CardContent>
          </Card>
          {shown.period === 'week' ? null : <SleepHeatmap report={shown} />}
          <SleepAfterDrinking report={shown} />
          <SleepAfterCaffeine report={shown} />
          <ConditionAfter report={shown} />
          <SymptomNotes report={shown} />
        </div>
      ) : null}
    </section>
  );
}
