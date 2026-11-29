// Symptom notes: short notes on a pain or symptom of a day (#380). Medical details are sensitive, so nothing here
// logs or repeats a note.
import { charCount } from '../../shared/contract';

export const symptomsPath = (date: string) => `/api/symptoms/${date}`;

export const maxSymptomNote = 500;

export type SymptomNote = { id: number; note: string };
export type SymptomDay = { date: string; notes: SymptomNote[] };

/** The first reason a note cannot be sent, or null when it can; `value` is what was typed. */
export function noteProblem(value: string) {
  const note = value.trim();
  if (!note) return 'Enter the symptom';
  if (charCount(note) > maxSymptomNote) {
    return `The note must be ${maxSymptomNote} characters or fewer`;
  }
  return null;
}
