import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';

import { toastWithUndo } from './components/toasts/toasts';
import { Button } from './components/ui/button';
import { EmptyState } from './components/ui/empty-state';
import { Input } from './components/ui/input';
import { Notice } from './components/ui/notice';
import { toast } from './components/ui/sonner';
import { inDailyRange, isValidDate } from './daily-date';
import { RequestError, requestJson } from './lib/api';
import { AddIcon } from './lib/icons';
import { apiKey } from './lib/query';
import { useApiWrite } from './lib/query-writes';
import { errorText, type NoticeValue, useNotice } from './lib/use-notice';
import { usedValues } from './lib/used-values';
import { cn } from './lib/utils';
import { MoreFoodsButton } from './more-foods-button';
import { remindersPath } from './reminder-text';
import { useReturnFocus } from './return-focus';
import { VisitDialog } from './visit-dialog';
import { type Visit, visitsPath } from './visit-text';
import { VisitTimeline } from './visit-timeline';

type Page = { visits: Visit[]; more: boolean };

/** One search's list on the clinic page. Under `apiKey(visitsPath)`, so a change refreshes it with the daily card's. */
const listKey = (words: string) => apiKey(visitsPath, 'list', words);

/** `today` is undefined while the server is still being asked, and null if it could not say. */
export function VisitsPage({ today }: { today: string | null | undefined }) {
  const remover = useApiWrite<unknown>(apiKey(visitsPath));
  const [params, setParams] = useSearchParams();
  const client = useQueryClient();
  // The search box, and the words of the search last asked for.
  const [query, setQuery] = useState('');
  const [words, setWords] = useState('');
  // A read of the list fetches pages up to this many visits: as many as are shown, so a save or a
  // delete keeps the place of someone who loaded more (#208). A new search starts at one page.
  const keep = useRef(0);
  const list = useQuery<Page, RequestError>({
    queryKey: listKey(words),
    queryFn: async ({ signal }) => {
      const path = `${visitsPath}?q=${encodeURIComponent(words)}`;
      let page = await requestJson<Page>(path, { signal });
      const read = [...page.visits];
      while (page.more && read.length < keep.current) {
        page = await requestJson<Page>(`${path}&offset=${read.length}`, { signal });
        read.push(...page.visits);
      }
      return { visits: read, more: page.more };
    },
  });
  // The list on screen and the words it was found by. It stays while the next search is on its way,
  // and when that search fails.
  const [shown, setShown] = useState<{ words: string; page: Page } | null>(null);
  if (list.data && shown?.page !== list.data) setShown({ words, page: list.data });
  // Visits whose delete can still be undone are hidden now and deleted when the undo toast ends (#438).
  const [hidden, setHidden] = useState<ReadonlySet<number>>(new Set());
  const loaded = shown?.page.visits ?? null;
  const visits = loaded && hidden.size ? loaded.filter((item) => !hidden.has(item.id)) : loaded;
  const more = shown?.page.more ?? false;
  const applied = shown?.words ?? '';
  const [loadingMore, setLoadingMore] = useState(false);
  // While a search or a reload runs, the next page would be read for the list being replaced.
  const searching = list.isFetching;
  // null: closed. Otherwise the visit being edited (null for a new one) and the date it starts on.
  const [editing, setEditing] = useState<{ visit: Visit | null; date: string } | null>(null);
  // Hidden while reading again, so a repeated failure is announced anew.
  const notice: NoticeValue | undefined =
    list.isError && !list.isFetching ? { kind: 'error', text: errorText(list.error) } : undefined;
  const { notice: pageNotice, error: pageError, clear: clearPage } = useNotice();
  // The words asked for now, for a page that arrives after another search was asked.
  const askedWords = useRef(words);
  useEffect(() => {
    askedWords.current = words;
  }, [words]);
  const heading = useRef<HTMLHeadingElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const { remember, returnFocus } = useReturnFocus(heading);
  const [moveFocus, setMoveFocus] = useState(0);

  // A deleted visit takes its buttons with it, and a closing dialog restores focus on a timer first.
  useEffect(() => {
    if (!moveFocus) return;
    const timer = setTimeout(() => heading.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, [moveFocus]);

  /** Reads the list for `next` from its first page; the same words read it again. */
  const search = (next: string) => {
    keep.current = 0;
    clearPage();
    setWords(next);
    void client.invalidateQueries({ queryKey: listKey(next), exact: true });
  };

  /**
   * After a save or a delete: reads the list again up to `count` visits, and tells the daily card and
   * the upcoming list, which show visits too.
   */
  const reload = (count: number) => {
    keep.current = count;
    clearPage();
    void client.invalidateQueries({ queryKey: apiKey(visitsPath) });
    void client.invalidateQueries({ queryKey: apiKey(remindersPath) });
  };

  // The daily page links here with ?new=<date> to record a visit on that day.
  const asked = params.get('new');
  useEffect(() => {
    if (asked === null) return;
    const inRange = isValidDate(asked) && inDailyRange(asked);
    // Without a usable date, wait for the server's today rather than open on a blank one.
    // If the server cannot say, open anyway and let the date be picked.
    if (!inRange && today === undefined) return;
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete('new');
        return next;
      },
      { replace: true },
    );
    setEditing({ visit: null, date: inRange ? asked : (today ?? '') });
  }, [asked, setParams, today]);

  const loadMore = async () => {
    const before = list.data;
    if (!before) return false;
    const key = listKey(words);
    // A search or a reload asked since replaces the list; a page read for the one before is dropped.
    const current = () =>
      askedWords.current === words &&
      client.getQueryData(key) === before &&
      client.isFetching({ queryKey: key, exact: true }) === 0;
    setLoadingMore(true);
    clearPage();
    try {
      const page = await requestJson<Page>(
        `${visitsPath}?q=${encodeURIComponent(words)}&offset=${before.visits.length}`,
      );
      if (!current()) return false;
      const next = { visits: [...before.visits, ...page.visits], more: page.more };
      keep.current = next.visits.length;
      client.setQueryData<Page>(key, next);
      return !page.more;
    } catch (cause) {
      if (current()) pageError(cause);
      return false;
    } finally {
      setLoadingMore(false);
    }
  };

  const openDialog = (opener: HTMLElement | null, visit: Visit | null) => {
    if (opener) remember(opener);
    setEditing({ visit, date: visit?.date ?? today ?? '' });
  };
  const closeDialog = () => {
    setEditing(null);
    returnFocus();
  };

  const unhide = (id: number) =>
    setHidden((current) => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });

  /** The undo window is over: deletes the visit for good. A failure brings it back with the reason. */
  const commitDelete = async (visit: Visit) => {
    try {
      await remover.mutateAsync({ path: `${visitsPath}/${visit.id}`, method: 'DELETE' });
    } catch (cause) {
      // Already gone counts as deleted; anything else puts the visit back with the reason.
      if (!(cause instanceof RequestError && cause.status === 404)) {
        unhide(visit.id);
        toast.error(errorText(cause));
        return;
      }
    }
    const key = listKey(askedWords.current);
    client.setQueryData<Page>(
      key,
      (current) =>
        current && { ...current, visits: current.visits.filter((item) => item.id !== visit.id) },
    );
    unhide(visit.id);
    reload(client.getQueryData<Page>(key)?.visits.length ?? 0);
  };

  /** Hides the visit and offers Undo; the delete itself waits for the toast to end. */
  const remove = (visit: Visit) => {
    setHidden((current) => new Set(current).add(visit.id));
    // The pressed Delete button goes away with the visit, so focus moves to the heading.
    setMoveFocus((count) => count + 1);
    toastWithUndo({
      message: 'Visit deleted',
      onUndo: () => unhide(visit.id),
      onExpire: () => void commitDelete(visit),
    });
  };

  return (
    <section aria-labelledby="visits-title" className="flex flex-col gap-6">
      <h2
        id="visits-title"
        ref={heading}
        tabIndex={-1}
        className="rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        Visits
      </h2>
      <div className="flex flex-wrap items-center gap-2">
        <form
          role="search"
          // A row of its own on a phone: beside the add button the field cut its hint short (#131).
          className="flex min-w-0 flex-1 basis-full gap-2 sm:basis-0"
          onSubmit={(event) => {
            event.preventDefault();
            search(query.trim());
          }}
        >
          <Input
            type="search"
            aria-label="Search clinic records"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <Button type="submit" variant="outline">
            Search
          </Button>
        </form>
        <Button onClick={(event) => openDialog(event.currentTarget, null)}>
          <AddIcon aria-hidden />
          Add visit
        </Button>
      </div>
      <Notice notice={notice} />
      {visits === null && !notice ? (
        <p role="status" className="text-body-sm text-muted-foreground">
          Loading…
        </p>
      ) : null}
      {visits?.length === 0 ? (
        <EmptyState
          title={applied ? 'No matching records' : 'No clinic records'}
          description={applied ? 'Try a different search term.' : 'Record your first clinic visit.'}
        />
      ) : null}
      {visits?.length ? (
        <VisitTimeline
          visits={visits}
          onEdit={(opener, visit) => openDialog(opener, visit)}
          onDelete={remove}
        />
      ) : null}
      {/* Always in the page: a status region added along with its text may not be read out. */}
      <p
        ref={status}
        role="status"
        tabIndex={-1}
        className={cn(
          'rounded-sm text-body-sm text-muted-foreground outline-none empty:hidden',
          'focus-visible:ring-[3px] focus-visible:ring-ring/50',
        )}
      >
        {visits?.length
          ? more
            ? `Showing ${visits.length} visits. There are more.`
            : `${visits.length} ${visits.length === 1 ? 'visit' : 'visits'}`
          : null}
      </p>
      {visits?.length && more ? (
        <MoreFoodsButton loading={loadingMore || searching} onLoad={loadMore} afterLast={status} />
      ) : null}
      <Notice notice={pageNotice} />
      {editing ? (
        <VisitDialog
          visit={editing.visit}
          date={editing.date}
          used={{
            clinics: usedValues(visits?.map((visit) => visit.clinic) ?? []),
          }}
          onClose={closeDialog}
          onSaved={() => {
            closeDialog();
            toast.success('Saved');
            // A new visit takes a place in the list, so one more is read to keep the last one shown.
            reload((loaded?.length ?? 0) + (editing.visit ? 0 : 1));
          }}
        />
      ) : null}
    </section>
  );
}
