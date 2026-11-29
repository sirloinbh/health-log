import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { Button } from './components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './components/ui/card';
import { Notice } from './components/ui/notice';
import { SkeletonText } from './components/ui/skeleton';
import { formatDate } from './daily-date';
import { RequestError } from './lib/api';
import { plural as countText } from './lib/format';
import { ConfirmIcon } from './lib/icons';
import { apiKey, type ApiRequest, useApiMutation, useApiQuery } from './lib/query';
import { errorText, type NoticeValue, useNotice } from './lib/use-notice';
import { medicationsPath } from './med-text';
import {
  type Reminder,
  reminderDetail,
  reminderKey,
  reminderPage,
  type Reminders,
  remindersPath,
  reminderTitle,
  whenText,
} from './reminder-text';
import { visitsPath } from './visit-text';
import { asRequest, useReadAfterWrites } from './writes';

const remindersKey = apiKey(remindersPath);

/**
 * Clinic appointments and medicine end days coming up within the lead time (#48), shown on the
 * dashboard and on today's daily page. Whoever shows it gives it a key per service day, so a page
 * left open past midnight loads the new day's list.
 */
export function RemindersCard() {
  const [marking, setMarking] = useState<string | null>(null);
  const { notice, status, error, clear } = useNotice();
  const [moveFocus, setMoveFocus] = useState(0);
  const heading = useRef<HTMLDivElement>(null);
  const live = useRef(true);
  const client = useQueryClient();
  const marker = useApiMutation<unknown, ApiRequest>(asRequest);
  // A day changed on the clinic or medicine page may still be on its way (#71).
  const ready = useReadAfterWrites(visitsPath, medicationsPath, remindersPath);
  // Read on every mount: the card is keyed per service day, and the list changes with the day.
  const query = useApiQuery<Reminders>(remindersKey, remindersPath, {
    enabled: ready,
    staleTime: 0,
  });
  const data = ready ? query.data : undefined;
  // A failed read; hidden while reading again, so a repeated failure is announced anew. What a
  // mark said comes first.
  const loadNotice: NoticeValue | undefined =
    query.isError && !query.isFetching
      ? { kind: 'error', text: errorText(query.error) }
      : undefined;
  const shown = notice ?? loadNotice;
  /** Resolves to whether the list could be read. */
  const load = async () => !(await query.refetch({ cancelRefetch: false })).isError;

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  // The pressed button is gone by now.
  useEffect(() => {
    if (!moveFocus) return;
    const timer = setTimeout(() => heading.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, [moveFocus]);

  const markDone = async (item: Reminder) => {
    if (marking) return;
    const key = reminderKey(item);
    // Cleared first, so the same failure twice is announced again.
    clear();
    setMarking(key);
    try {
      await marker.mutateAsync({
        path: `${remindersPath}/done`,
        method: 'POST',
        body: { kind: item.kind, id: item.id, dueOn: item.dueOn },
      });
      if (!live.current) return;
      // A read still on its way left before the mark landed, and its list would bring it back.
      void client.cancelQueries({ queryKey: remindersKey, exact: true });
      client.setQueryData<Reminders>(
        remindersKey,
        (current) =>
          current && {
            ...current,
            reminders: current.reminders.filter((other) => reminderKey(other) !== key),
          },
      );
      status(`${reminderTitle(item)} reminder marked as done.`);
      setMoveFocus((count) => count + 1);
    } catch (cause) {
      if (!live.current) return;
      if (!(cause instanceof RequestError && cause.status === 404)) {
        error(cause);
        return;
      }
      // Moved to another day or deleted on another screen: the list on screen is out of date.
      // Focus moves once the new list is in, so it does not cut off the word about it, and the
      // pressed button is gone by then. The buttons wait until then as well: a mark sent meanwhile
      // could land before the read and be brought back by it.
      if (await load()) {
        if (!live.current) return;
        status('The date was changed or the item was removed elsewhere, so the list was reloaded.');
        setMoveFocus((count) => count + 1);
      }
    } finally {
      if (live.current) setMarking(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div ref={heading} tabIndex={-1} className="outline-none">
          <CardTitle asHeading="h2">Upcoming</CardTitle>
        </div>
        {data ? (
          <CardDescription>
            Clinic appointments and the end of medication courses are shown{' '}
            {countText(data.leadDays, 'day')} ahead (until {formatDate(data.until)}).
          </CardDescription>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Notice notice={shown} />
        {shown?.kind === 'error' && data === undefined ? (
          <Button
            variant="outline"
            className="self-start"
            onClick={() => {
              clear();
              void load();
              // Trying again removes this button, which would drop keyboard focus to the page (#65).
              setMoveFocus((count) => count + 1);
            }}
          >
            Try again
          </Button>
        ) : null}
        {!shown && data === undefined ? (
          <div role="status" aria-busy="true" aria-label="Loading upcoming items">
            <SkeletonText lines={2} />
          </div>
        ) : null}
        {data?.reminders.length === 0 ? (
          <p className="text-body-sm text-muted-foreground">
            No clinic appointments or medication end dates in the next{' '}
            {countText(data.leadDays, 'day')}.
          </p>
        ) : null}
        {data?.reminders.length ? (
          <ul aria-label="Upcoming" className="flex flex-col gap-3">
            {data.reminders.map((item) => {
              const key = reminderKey(item);
              const title = reminderTitle(item);
              const detail = reminderDetail(item);
              const page = reminderPage(item);
              const busy = marking === key;
              return (
                <li
                  key={key}
                  className="flex flex-col gap-2 rounded-lg border p-3 text-body-sm sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span
                        className={
                          item.daysLeft === 0
                            ? 'rounded-md bg-primary px-2 py-1 text-caption font-medium text-primary-foreground'
                            : 'rounded-md bg-muted px-2 py-1 text-caption font-medium'
                        }
                      >
                        {whenText(item.daysLeft)}
                      </span>
                      <span className="text-muted-foreground">{formatDate(item.dueOn)}</span>
                    </span>
                    <span className="font-medium wrap-anywhere">{title}</span>
                    {detail ? (
                      <span className="wrap-anywhere text-muted-foreground">{detail}</span>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <Button asChild variant="ghost" size="sm">
                      <Link to={page.to}>{page.label}</Link>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      // It hides the reminder only, so the name says so; while busy, it says that
                      // too, as aria-busy alone is not read out.
                      aria-label={`${title} reminder ${busy ? 'marking as done' : 'done'}`}
                      // aria-disabled, not disabled: a disabled button drops keyboard focus (#98).
                      aria-disabled={marking !== null || undefined}
                      aria-busy={busy || undefined}
                      className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
                      onClick={() => void markDone(item)}
                    >
                      <ConfirmIcon aria-hidden />
                      {busy ? 'Working…' : 'Done'}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}
