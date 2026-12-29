import { createContext, useCallback, useContext, useEffect, useState } from 'react';

type Report = () => () => void;

/** How a form tells the page around it that it holds input that was not saved. Outside such a page it does nothing. */
export const UnsavedFormsContext = createContext<Report>(() => () => {});

/** For the page: whether any form inside holds unsaved input, and the function to hand to `UnsavedFormsContext`. */
export function useUnsavedForms() {
  const [count, setCount] = useState(0);
  const report = useCallback<Report>(() => {
    setCount((current) => current + 1);
    return () => setCount((current) => current - 1);
  }, []);
  return { unsaved: count > 0, report };
}

/**
 * For a form: reports `unsaved` until it turns false or the form is gone. A save on its way does not count: it
 * finishes after its day was left, and a failure is told in a toast (#71).
 */
export function useReportUnsaved(unsaved: boolean) {
  const report = useContext(UnsavedFormsContext);
  useEffect(() => (unsaved ? report() : undefined), [unsaved, report]);
}

/** Whether any value of a form differs from the one it started with. */
export const formChanged = <T extends object>(form: T, initial: T) =>
  (Object.keys(initial) as (keyof T)[]).some((key) => form[key] !== initial[key]);
