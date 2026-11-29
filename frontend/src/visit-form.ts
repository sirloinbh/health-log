// The clinic visit form: what the dialog holds while typing, and the rules that turn it into the
// request body (#211, #378). Kept apart from the screen so each rule can be tested on its own.

import { charCount } from './check-text';
import { dailyRangeText, inDailyRange, isValidDate } from './daily-date';
import type { Visit } from './visit-text';

export type Draft = {
  date: string;
  clinic: string;
  reason: string;
  treatment: string;
  nextVisitOn: string;
};

/** What a save sends: text as typed, a blank next appointment as null. */
export type VisitBody = {
  date: string;
  clinic: string;
  reason: string;
  treatment: string;
  nextVisitOn: string | null;
};

/** The form for a visit being edited, or a blank one starting on `date`. */
export const draftOf = (visit: Visit | null, date: string): Draft => ({
  date: visit?.date ?? date,
  clinic: visit?.clinic ?? '',
  reason: visit?.reason ?? '',
  treatment: visit?.treatment ?? '',
  nextVisitOn: visit?.nextVisitOn ?? '',
});

/** The first field longer than the server takes, counted in characters as it counts them (#92). */
export const tooLong = (fields: [label: string, value: string, max: number][]) => {
  const found = fields.find(([, value, max]) => charCount(value.trim()) > max);
  return found ? `${found[0]} must be ${found[2]} characters or fewer` : null;
};

/** The request body, or the first reason it cannot be sent. */
export function readDraft(draft: Draft): VisitBody | string {
  if (!isValidDate(draft.date)) return 'Choose a visit date';
  // The daily page opens only these days (#50); a visit outside them could never be seen there.
  if (!inDailyRange(draft.date)) return `Visit date: ${dailyRangeText}`;
  if (!draft.clinic.trim()) return 'Enter the clinic name';
  const long = tooLong([
    ['Clinic name', draft.clinic, 100],
    ['Reason', draft.reason, 300],
    ['Treatment', draft.treatment, 300],
  ]);
  if (long) return long;
  if (draft.nextVisitOn && !isValidDate(draft.nextVisitOn))
    return 'The next appointment date is not valid';
  if (draft.nextVisitOn && !inDailyRange(draft.nextVisitOn))
    return `Next appointment: ${dailyRangeText}`;
  if (draft.nextVisitOn && draft.nextVisitOn < draft.date) {
    return 'The next appointment date cannot be before the visit date';
  }
  return {
    date: draft.date,
    clinic: draft.clinic,
    reason: draft.reason,
    treatment: draft.treatment,
    nextVisitOn: draft.nextVisitOn || null,
  };
}
