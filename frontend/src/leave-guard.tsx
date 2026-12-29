import {
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react';
import { type To, UNSAFE_NavigationContext as NavigationContext, useLocation } from 'react-router';

import { type Ask, LeaveGuardContext } from './use-leave-guard';

/** The position React Router gives each history entry; an entry made by a plain hash link has none. */
const historyIndex = () => (window.history.state as { idx?: number } | null)?.idx ?? null;

/**
 * Lets the page inside hold back every move to another address (#563): links, the main menu, the search, Back and
 * Forward. React Router's own `useBlocker` needs its data router, which adds about 20 KiB to the app. So this wraps
 * the two ways a `BrowserRouter` moves: its navigator, which all links and `useNavigate` go through, and the browser's
 * popstate event. It has to be the direct child of the router and mount together with it.
 */
export function LeaveGuardProvider({ children }: { children: ReactNode }) {
  const navigation = useContext(NavigationContext);
  const location = useLocation();
  const ask = useRef<Ask | null>(null);
  const setAsk = useCallback((next: Ask | null) => {
    ask.current = next;
  }, []);

  // The entry on screen. Popstate comes after the browser has already moved, so it has to be remembered.
  const shown = useRef({ index: historyIndex(), pathname: location.pathname });
  useEffect(() => {
    shown.current = { index: historyIndex(), pathname: location.pathname };
  }, [location]);

  // Browsers call the window's popstate listeners in the order they were added. The layout effect of a child runs before
  // its parent's, so this one comes before the router's own and can keep the move from it.
  useLayoutEffect(() => {
    // Set while the browser goes back to the entry on screen: the move to ask about once it is there.
    let returning: (() => void) | null = null;
    let agreed = false;
    const onPop = (event: PopStateEvent) => {
      if (returning) {
        event.stopImmediatePropagation();
        const leave = returning;
        returning = null;
        if (ask.current) ask.current(leave);
        else leave();
        return;
      }
      if (agreed) {
        agreed = false;
        return;
      }
      const { index, pathname } = shown.current;
      const target = historyIndex();
      if (!ask.current || window.location.pathname === pathname) return;
      // Without both positions there is no telling how far to go back.
      if (index === null || target === null || index === target) return;
      event.stopImmediatePropagation();
      const steps = target - index;
      returning = () => {
        agreed = true;
        window.history.go(steps);
      };
      window.history.go(-steps);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const guarded = useMemo(() => {
    const { navigator } = navigation;
    const hold = (to: To, go: () => void) => {
      const pathname = typeof to === 'string' ? to.split(/[?#]/)[0] : to.pathname;
      if (ask.current && pathname && pathname !== window.location.pathname) ask.current(go);
      else go();
    };
    return {
      ...navigation,
      navigator: {
        ...navigator,
        push: (...args: Parameters<typeof navigator.push>) =>
          hold(args[0], () => navigator.push(...args)),
        replace: (...args: Parameters<typeof navigator.replace>) =>
          hold(args[0], () => navigator.replace(...args)),
      },
    };
  }, [navigation]);

  return (
    <NavigationContext value={guarded}>
      <LeaveGuardContext value={setAsk}>{children}</LeaveGuardContext>
    </NavigationContext>
  );
}
