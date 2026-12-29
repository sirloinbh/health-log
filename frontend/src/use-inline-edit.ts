import { useEffect, useRef, useState } from 'react';

/**
 * A row's edit form that opens below it. Closing it takes away the Save or Cancel button that had the focus, so focus
 * goes back to the row's Edit button (#551): once that button is enabled, and only if focus is nowhere else by then.
 */
export function useInlineEdit(disabled: boolean) {
  const [editing, setEditing] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);
  useEffect(() => {
    if (!returning.current || editing || disabled) return;
    returning.current = false;
    if (document.activeElement === document.body) editButton.current?.focus();
  }, [editing, disabled]);
  return {
    editing,
    editButton,
    toggle: () => setEditing((open) => !open),
    close: () => {
      returning.current = true;
      setEditing(false);
    },
  };
}
