// Reminders as the API sends them (#48), and how they read on screen.
import { plural } from './lib/format';
import { medicationsPagePath } from './med-text';
import { visitsPagePath } from './visit-text';

type Due = {
  id: number;
  dueOn: string;
  /** Days from the service's today: 0 is today. */
  daysLeft: number;
};

export type Reminder =
  | (Due & {
      kind: 'visit';
      clinic: string;
      /** The treatment given at that visit. */
      treatment: string | null;
    })
  | (Due & { kind: 'medication'; name: string });

export type Reminders = {
  /** The service's today (Asia/Seoul). */
  today: string;
  /** The last day shown, `leadDays` after today. */
  until: string;
  leadDays: number;
  reminders: Reminder[];
};

/** Path every reminder write goes under, so a reload waits for it (#71). */
export const remindersPath = '/api/reminders';

/** "Today", "Tomorrow", "In 3 days", and "Overdue by 1 day" for a date already past (#207, #306). */
export const whenText = (daysLeft: number) =>
  daysLeft === 0
    ? 'Today'
    : daysLeft === 1
      ? 'Tomorrow'
      : daysLeft < 0
        ? `Overdue by ${plural(-daysLeft, 'day')}`
        : `In ${plural(daysLeft, 'day')}`;

/** "Sample Clinic · Dermatology appointment", "Sample tablet ends". */
export const reminderTitle = (item: Reminder) =>
  item.kind === 'visit' ? `${item.clinic} appointment` : `${item.name} ends`;

/** What came before, when it helps: "Last treatment: laser". */
export const reminderDetail = (item: Reminder) =>
  item.kind === 'visit' && item.treatment ? `Last treatment: ${item.treatment}` : null;

/** The page the record is written on. */
export const reminderPage = (item: Reminder) =>
  item.kind === 'visit'
    ? { to: visitsPagePath, label: 'Clinic records' }
    : { to: medicationsPagePath, label: 'Medication records' };

/** Stable across reloads, and apart for a visit and a medicine with the same id. */
export const reminderKey = (item: Reminder) => `${item.kind}-${item.id}-${item.dueOn}`;
