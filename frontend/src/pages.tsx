import { lazyPage } from './lib/lazy-page';

// #425: each page is its own chunk; the Daily record stays in the entry bundle because it is the start page.
// The app preloads the rest when the browser is idle.
export const ClinicPage = lazyPage(() => import('./clinic').then((m) => m.ClinicPage));
export const LabsPage = lazyPage(() => import('./labs').then((m) => m.LabsPage));
export const ReportPage = lazyPage(() => import('./report').then((m) => m.ReportPage));
export const LevelPage = lazyPage(() => import('./level/level-page').then((m) => m.LevelPage));
export const QuickEntryPage = lazyPage(() => import('./quick-entry').then((m) => m.QuickEntryPage));
export const GoalsSettings = lazyPage(() =>
  import('./goals-settings').then((m) => m.GoalsSettings),
);
export const ExportCard = lazyPage(() => import('./export').then((m) => m.ExportCard));
export const BackupCard = lazyPage(() => import('./backup').then((m) => m.BackupCard));

const all = [
  ClinicPage,
  LabsPage,
  ReportPage,
  LevelPage,
  QuickEntryPage,
  GoalsSettings,
  ExportCard,
  BackupCard,
];

/** Loads every page chunk; a failure is ignored here because the page itself retries when it is opened. */
export const preloadPages = () => Promise.allSettled(all.map((page) => page.preload()));
