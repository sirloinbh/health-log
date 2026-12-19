import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';

import { toastWithUndo } from './components/toasts/toasts';
import { Button } from './components/ui/button';
import { toast } from './components/ui/sonner';
import { inDailyRange, isValidDate } from './daily-date';
import { serviceToday } from './lib/format';
import { AddIcon } from './lib/icons';
import { apiKey, useApiQuery } from './lib/query';
import { usedValues } from './lib/used-values';
import { type Medication, type MedicationLists, medicationsPath } from './med-text';
import { MedicationCard } from './medication-card';
import { MedicationDialog, type Start } from './medication-dialog';
import { RecordNotice } from './record-page';
import { remindersPath } from './reminder-text';
import { useRecordPage } from './use-record-page';
import { type Visit, visitsPath } from './visit-text';

// Under `apiKey(medicationsPath)` and `apiKey(visitsPath)`, so a change refreshes them with the daily card's.
const listsKey = apiKey(medicationsPath, 'lists');
const recentVisitsKey = apiKey(visitsPath, 'recent');

const sections = [
  { key: 'current', title: 'Taking now', empty: 'No medication is being taken now.' },
  { key: 'upcoming', title: 'Starting soon', empty: null },
  { key: 'past', title: 'Past medication', empty: 'No finished medication.' },
] as const;

function hideMedicines(lists: MedicationLists, hidden: ReadonlySet<number>): MedicationLists {
  const keep = (items: Medication[]) => items.filter((item) => !hidden.has(item.id));
  return {
    ...lists,
    current: keep(lists.current),
    upcoming: keep(lists.upcoming),
    past: keep(lists.past),
  };
}

/**
 * A new medicine starts on today in the service time zone by this device's clock, so adding never
 * waits for the server (user decision on #204, #306). The date stays editable.
 */
export function MedicationsPage() {
  const [params, setParams] = useSearchParams();
  const query = useApiQuery<MedicationLists>(listsKey, medicationsPath);
  // A failed read keeps the lists already shown.
  // Medicines whose delete can still be undone are hidden now and deleted when the undo toast ends (#438).
  const [hidden, setHidden] = useState<ReadonlySet<number>>(new Set());
  const loaded = query.data ?? null;
  const lists = loaded && hidden.size ? hideMedicines(loaded, hidden) : loaded;
  const everyMedicine = lists ? [...lists.current, ...lists.upcoming, ...lists.past] : [];
  // The recent visits offered as where a medicine was prescribed; without them it can still be saved.
  const recent = useApiQuery<{ visits: Visit[] }>(recentVisitsKey, visitsPath);
  const visits = recent.data?.visits ?? [];
  // null: closed. Otherwise the medicine being edited (null for a new one) and where it starts.
  const [editing, setEditing] = useState<{ item: Medication | null; start: Start } | null>(null);
  const { client, notice, status, clear, heading, remember, returnFocus, refocus, reload, remove } =
    useRecordPage({
      failure: query,
      // The lists, the daily card and the upcoming list read again.
      invalidate: [apiKey(medicationsPath), apiKey(remindersPath)],
    });

  const retry = async () => {
    // A word in its place: a list already on screen does not look fixed while the new one is on
    // its way.
    status('Reloading the list…');
    if (recent.isError) void recent.refetch();
    const result = await query.refetch({ cancelRefetch: false });
    if (result.isError) clear();
    else status('The list was reloaded.');
  };

  // A visit links here with ?visit=<id>&date=<its date> to record what was prescribed there.
  const askedVisit = params.get('visit');
  const askedDate = params.get('date');
  useEffect(() => {
    if (askedVisit === null) return;
    const inRange = askedDate !== null && isValidDate(askedDate) && inDailyRange(askedDate);
    // Keeps the Medications view in the address, drops only the link's own words.
    setParams({ view: 'medications' }, { replace: true });
    setEditing({
      item: null,
      start: {
        date: inRange ? askedDate : serviceToday(),
        visitId: /^[1-9]\d*$/.test(askedVisit) ? askedVisit : '',
        visitDate: inRange ? askedDate : undefined,
      },
    });
  }, [askedDate, askedVisit, setParams]);

  const openDialog = (opener: HTMLElement, item: Medication | null) => {
    remember(opener);
    setEditing({ item, start: { date: serviceToday(), visitId: '' } });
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

  /** The undo window is over: deletes the medicine for good. A failure brings it back (the reason is toasted). */
  const commitDelete = async (item: Medication) => {
    try {
      await remove(
        `${medicationsPath}/${item.id}`,
        () => {
          client.setQueryData<MedicationLists>(listsKey, (current) =>
            current
              ? {
                  ...current,
                  current: current.current.filter((other) => other.id !== item.id),
                  upcoming: current.upcoming.filter((other) => other.id !== item.id),
                  past: current.past.filter((other) => other.id !== item.id),
                }
              : current,
          );
          unhide(item.id);
        },
        true,
      );
    } catch {
      // `remove` already showed the reason; the medicine comes back.
      unhide(item.id);
    }
  };

  /** Hides the medicine and offers Undo; the delete itself waits for the toast to end. */
  const removeMedication = (item: Medication) => {
    setHidden((current) => new Set(current).add(item.id));
    // The pressed Delete button goes away with the card, so focus moves to the heading.
    refocus();
    toastWithUndo({
      message: 'Medication deleted',
      onUndo: () => unhide(item.id),
      onExpire: () => void commitDelete(item),
    });
  };

  return (
    <section aria-labelledby="medications-title" className="flex flex-col gap-6">
      <h2
        id="medications-title"
        ref={heading}
        tabIndex={-1}
        className="rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        Medications
      </h2>
      <div>
        <Button onClick={(event) => openDialog(event.currentTarget, null)}>
          <AddIcon aria-hidden />
          Add medication
        </Button>
      </div>
      <RecordNotice
        notice={notice}
        onRetry={() => {
          void retry();
        }}
        refocus={refocus}
      />
      {lists === null && !notice ? (
        <p role="status" className="text-body-sm text-muted-foreground">
          Loading…
        </p>
      ) : null}
      {lists
        ? sections.map(({ key, title, empty }) => {
            const items = lists[key];
            if (!items.length && empty === null) return null;
            return (
              <section key={key} aria-labelledby={`med-${key}`} className="flex flex-col gap-3">
                <h3 id={`med-${key}`}>
                  {title} <span className="text-muted-foreground">{items.length}</span>
                </h3>
                {items.length ? (
                  <div className="grid gap-4 md:grid-cols-2">
                    {items.map((item) => (
                      <MedicationCard
                        key={item.id}
                        item={item}
                        onEdit={(opener) => openDialog(opener, item)}
                        onDelete={() => removeMedication(item)}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="text-body-sm text-muted-foreground">{empty}</p>
                )}
              </section>
            );
          })
        : null}
      {editing ? (
        <MedicationDialog
          item={editing.item}
          start={editing.start}
          visits={visits}
          used={{
            names: usedValues(everyMedicine.map((medicine) => medicine.name)),
            doses: usedValues(everyMedicine.map((medicine) => medicine.dose)),
            directions: usedValues(everyMedicine.map((medicine) => medicine.directions)),
          }}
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
