import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Moves focus to a card's heading once the button that held it is gone, for example after a delete. It waits for a
 * timer, as a closing dialog restores focus on a timer of its own first.
 */
export function useHeadingFocus<T extends HTMLElement = HTMLDivElement>() {
  const heading = useRef<T>(null);
  const [moves, setMoves] = useState(0);
  useEffect(() => {
    if (!moves) return;
    const timer = setTimeout(() => heading.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, [moves]);
  const focusHeading = useCallback(() => setMoves((count) => count + 1), []);
  return { heading, focusHeading };
}
