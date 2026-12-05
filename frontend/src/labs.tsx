import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { Button } from './components/ui/button';
import { Input } from './components/ui/input';
import { Label } from './components/ui/label';
import { toast } from './components/ui/sonner';
import { LabCard } from './lab-card';
import { LabDialog } from './lab-dialog';
import { type LabResult, labsPath } from './lab-text';
import { LabTrendCard } from './lab-trend-card';
import { RequestError, requestJson } from './lib/api';
import { AddIcon } from './lib/icons';
import { apiKey, useApiQuery } from './lib/query';
import { usedValues } from './lib/used-values';
import { RecordNotice } from './record-page';
import { useRecordPage } from './use-record-page';
import { type Visit, visitsPath } from './visit-text';

type Page = { results: LabResult[]; more: boolean };

const recentVisitsKey = apiKey(visitsPath, 'recent');

export function LabsPage() {
  const [words, setWords] = useState('');
  const [search, setSearch] = useState('');
  // Under apiKey(labsPath), so one invalidation after a write refreshes the list.
  const query = useInfiniteQuery<Page, RequestError, { pages: Page[] }, readonly unknown[], number>(
    {
      queryKey: apiKey(labsPath, 'list', search),
      initialPageParam: 0,
      queryFn: ({ pageParam, signal }) =>
        requestJson<Page>(`${labsPath}?q=${encodeURIComponent(search)}&offset=${pageParam}`, {
          signal,
        }),
      getNextPageParam: (last, pages) =>
        last.more ? pages.reduce((count, page) => count + page.results.length, 0) : undefined,
    },
  );
  const results = query.data?.pages.flatMap((page) => page.results) ?? null;
  const recent = useApiQuery<{ visits: Visit[] }>(recentVisitsKey, visitsPath);
  const visits = recent.data?.visits ?? [];
  // null: closed. Otherwise the result being edited (null for a new one).
  const [editing, setEditing] = useState<{ item: LabResult | null } | null>(null);
  const { notice, heading, refocus, remember, returnFocus, reload, remove } = useRecordPage({
    failure: query,
    invalidate: [apiKey(labsPath)],
  });

  const closeDialog = () => {
    setEditing(null);
    returnFocus();
  };

  const more = query.hasNextPage;

  return (
    <section aria-labelledby="page-title" className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1
          id="page-title"
          ref={heading}
          tabIndex={-1}
          className="rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          Lab results
        </h1>
      </header>
      <div className="flex flex-wrap items-end gap-3">
        <Button
          onClick={(event) => {
            remember(event.currentTarget);
            setEditing({ item: null });
          }}
        >
          <AddIcon aria-hidden />
          Add test result
        </Button>
        <form
          role="search"
          className="flex items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            setSearch(words.trim());
          }}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="lab-search">Search by test name</Label>
            <Input
              id="lab-search"
              autoComplete="off"
              maxLength={100}
              value={words}
              onChange={(event) => setWords(event.target.value)}
            />
          </div>
          <Button type="submit" variant="outline">
            Search
          </Button>
        </form>
      </div>
      <LabTrendCard />
      <RecordNotice
        notice={notice}
        onRetry={() => {
          void query.refetch();
        }}
        refocus={refocus}
      />
      {results === null && !notice ? (
        <p role="status" className="text-body-sm text-muted-foreground">
          Loading…
        </p>
      ) : null}
      {results && !results.length ? (
        <p className="text-body-sm text-muted-foreground">
          {search ? 'No test result matches this search.' : 'No test results recorded yet.'}
        </p>
      ) : null}
      {results?.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {results.map((item) => (
            <LabCard
              key={item.id}
              item={item}
              onEdit={(opener) => {
                remember(opener);
                setEditing({ item });
              }}
              onDelete={() => remove(`${labsPath}/${item.id}`)}
            />
          ))}
        </div>
      ) : null}
      {results?.length && more ? (
        <Button
          variant="outline"
          className="self-start"
          aria-disabled={query.isFetchingNextPage || undefined}
          onClick={() => {
            if (!query.isFetchingNextPage) void query.fetchNextPage();
          }}
        >
          {query.isFetchingNextPage ? 'Loading…' : 'Show more'}
        </Button>
      ) : null}
      {editing ? (
        <LabDialog
          item={editing.item}
          visits={visits}
          units={usedValues(results?.map((result) => result.unit) ?? [], [
            'mg/dL',
            'mmol/L',
            'g/dL',
            'U/L',
            '%',
          ])}
          onClose={closeDialog}
          onSaved={() => {
            closeDialog();
            toast.success('Saved');
            reload();
          }}
        />
      ) : null}
    </section>
  );
}
