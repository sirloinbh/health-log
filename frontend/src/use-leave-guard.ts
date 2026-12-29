import { createContext, useContext, useEffect } from 'react';

/** Asks the person, and runs `leave` when they agree. */
export type Ask = (leave: () => void) => void;

/** Where `LeaveGuardProvider` (leave-guard.tsx) takes the question from. Outside it nothing is held back. */
export const LeaveGuardContext = createContext<(ask: Ask | null) => void>(() => {});

/** For a page: while `active`, a move to another address goes through `ask` instead of happening at once. */
export function useLeaveGuard(active: boolean, ask: Ask) {
  const setAsk = useContext(LeaveGuardContext);
  useEffect(() => {
    if (!active) return;
    setAsk(ask);
    return () => setAsk(null);
  }, [active, ask, setAsk]);
}
