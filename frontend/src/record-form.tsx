import type { ReactNode } from 'react';

import { Button } from './components/ui/button';
import { DialogFooter } from './components/ui/dialog';
import { Label } from './components/ui/label';

// The parts the medication and lab result dialogs share (#426).

export function RecordField({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

/** Cancel and Save at the foot of a record dialog. Both stay focusable while busy: a disabled button drops focus to the page (#98). */
export function RecordDialogActions({ saving, onClose }: { saving: boolean; onClose: () => void }) {
  return (
    <DialogFooter>
      <Button
        type="button"
        variant="outline"
        aria-disabled={saving || undefined}
        className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
        onClick={() => {
          if (!saving) onClose();
        }}
      >
        Cancel
      </Button>
      <Button
        type="submit"
        aria-disabled={saving || undefined}
        aria-busy={saving || undefined}
        className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
      >
        {saving ? 'Saving…' : 'Save'}
      </Button>
    </DialogFooter>
  );
}
