import { type QueryKey, useQueryClient } from '@tanstack/react-query';

import { toast } from './components/ui/sonner';
import { RequestError } from './lib/api';
import { useApiWrite } from './lib/query-writes';
import { errorText, type NoticeValue, useNotice } from './lib/use-notice';
import { useReturnFocus } from './return-focus';
import { useHeadingFocus } from './use-heading-focus';

// The state the medication and lab result pages share: the words about a read, where focus goes after a
// dialog closes or a card is deleted, and the delete itself (#426).

export function useRecordPage({
  failure,
  invalidate,
}: {
  /** The list query's state: a failed read shows over the words about the last action. */
  failure: { isError: boolean; isFetching: boolean; error: unknown };
  /** The keys that read again after a save or a delete. */
  invalidate: readonly QueryKey[];
}) {
  const remover = useApiWrite<unknown>(invalidate[0] ?? []);
  const client = useQueryClient();
  // The words about a read the person asked for. A failed read shows over them, hidden while reading
  // again, so the same failure twice is announced again.
  const { notice: said, status, clear } = useNotice();
  const failed: NoticeValue | undefined =
    failure.isError && !failure.isFetching
      ? { kind: 'error', text: errorText(failure.error) }
      : undefined;
  const notice = failed ?? said;
  const { heading, focusHeading: refocus } = useHeadingFocus<HTMLHeadingElement>();
  const { remember, returnFocus } = useReturnFocus(heading);

  /** After a save or a delete: the lists read again. */
  const reload = () => {
    clear();
    for (const queryKey of invalidate) void client.invalidateQueries({ queryKey });
  };

  /**
   * Deletes the record at `path`; `dropped` runs once it is gone, before the lists read again.
   * `quiet` skips the "Deleted" toast and the focus move, for a delete the page already announced.
   */
  const remove = async (path: string, dropped?: () => void, quiet = false) => {
    try {
      await remover.mutateAsync({ path, method: 'DELETE' });
    } catch (cause) {
      // Already gone counts as deleted; anything else keeps the dialog open with the reason.
      if (!(cause instanceof RequestError && cause.status === 404)) {
        toast.error(errorText(cause));
        throw cause;
      }
    }
    if (!quiet) toast.success('Deleted');
    dropped?.();
    if (!quiet) refocus();
    reload();
  };

  return { client, notice, status, clear, heading, remember, returnFocus, refocus, reload, remove };
}
