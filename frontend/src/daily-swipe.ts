import { type TouchEvent, useRef } from 'react';

// A swipe moves a day when it is mostly sideways and long enough that a scroll or a tap is not read as one.
const minDistance = 70;
const sidewaysRatio = 1.5;
// Fields and anything that scrolls or drags on its own keep their own gestures.
const ownGesture =
  'input, textarea, select, [role="slider"], [role="dialog"], table, [data-no-swipe]';

/** Which day a finished swipe asks for: right shows the day before, left the day after. */
export function swipeStep(dx: number, dy: number): -1 | 1 | null {
  if (Math.abs(dx) < minDistance || Math.abs(dx) < Math.abs(dy) * sidewaysRatio) return null;
  return dx > 0 ? -1 : 1;
}

/** Touch handlers that call `onStep` with -1 (previous day) or 1 (next day) after a sideways swipe. */
export function useDaySwipe(onStep: (step: -1 | 1) => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart: (event: TouchEvent) => {
      const touch = event.touches[0];
      const own = event.target instanceof Element && event.target.closest(ownGesture);
      start.current =
        touch && !own && event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
    },
    onTouchEnd: (event: TouchEvent) => {
      const touch = event.changedTouches[0];
      const from = start.current;
      start.current = null;
      if (!touch || !from) return;
      const step = swipeStep(touch.clientX - from.x, touch.clientY - from.y);
      if (step) onStep(step);
    },
    onTouchCancel: () => {
      start.current = null;
    },
  };
}
