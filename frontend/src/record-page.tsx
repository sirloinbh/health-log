import { Button } from './components/ui/button';
import { Notice } from './components/ui/notice';
import type { NoticeValue } from './lib/use-notice';

/** The words about the list and, after a failure, a button to read it again. */
export function RecordNotice({
  notice,
  onRetry,
  refocus,
}: {
  notice: NoticeValue | undefined;
  onRetry: () => void;
  refocus: () => void;
}) {
  return (
    <>
      <Notice notice={notice} />
      {notice?.kind === 'error' ? (
        <Button
          variant="outline"
          className="self-start"
          onClick={() => {
            onRetry();
            // Trying again removes this button, which would drop keyboard focus to the page (#65, #127).
            refocus();
          }}
        >
          Try again
        </Button>
      ) : null}
    </>
  );
}
