import type { PointerEvent } from 'react';

/** Elements that take a press for themselves: a tap on one must not start (or capture) a swipe of the row around it. */
const interactive =
  'button, a, input, select, textarea, summary, label, [role="button"], [role="radio"]';

/**
 * #438: design-system 1.9.0 makes the swipe row capture the pointer on every press, which redirects the release (and so
 * the click) away from a control inside it. Put this on the content of a `SwipeToDelete` row: a press that starts on a
 * control stays with the control, while a drag that starts on plain area still swipes the row.
 */
export function ownPress(event: PointerEvent) {
  if (event.target instanceof Element && event.target.closest(interactive)) event.stopPropagation();
}
