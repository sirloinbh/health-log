import { type QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { FlaskConical, Milestone, Stethoscope, Zap } from 'lucide-react';
import { type ReactNode, Suspense, useEffect, useState } from 'react';
import {
  createBrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useRouteError,
} from 'react-router';
import { RouterProvider } from 'react-router/dom';

import { AppShell, type NavItem } from './components/layout/app-shell';
import { EmptyState } from './components/ui/empty-state';
import { Skeleton } from './components/ui/skeleton';
import { Toaster } from './components/ui/sonner';
import { DailyPage, TodayRedirect } from './daily';
import { FirstRunGuide } from './first-run-guide';
import { goalSettingsPath } from './goal-text';
import { type Health, healthText } from './health';
import { labsPagePath } from './lab-text';
import { requestJson } from './lib/api';
import { DashboardIcon, DayLogIcon, SettingsIcon } from './lib/icons';
import { apiKey, createQueryClient } from './lib/query';
import { PageBoundary } from './load-boundary';
import { medicationsPagePath } from './med-text';
import {
  BackupCard,
  ClinicPage,
  ExportCard,
  GoalsSettings,
  LabsPage,
  LevelPage,
  preloadPages,
  QuickEntryPage,
  ReportPage,
} from './pages';
import { searchContent } from './search-content';
import { AccountActions, SignInGate } from './sign-in';
import { visitsPagePath } from './visit-text';

// Every page URL lives here (central docs/directory-rules.md).
const pages = {
  start: '/',
  quick: '/quick',
  daily: '/daily',
  dashboard: '/dashboard',
  visits: visitsPagePath,
  labs: labsPagePath,
  // #415: the long-term goal as levels Lv0 to Lv11 (central module, project-standards#1268).
  level: '/level',
  settings: goalSettingsPath,
} as const;

// Main menu (LNB) items, in display order.
// Order (project-standards#1128, health-log#350, #432): day log, Quick entry, Clinic, Dashboard, then Lab results,
// Level and Settings. The phone's bottom tab bar shows the first four; the rest open from its "More" sheet. The
// Week and 12-week views are periods of the Dashboard (#384). Quick entry follows the day log by the user's decision on #350.
const nav: NavItem[] = [
  { to: pages.daily, label: 'Daily record', icon: DayLogIcon },
  { to: pages.quick, label: 'Quick entry', icon: Zap },
  { to: pages.visits, label: 'Clinic', icon: Stethoscope },
  { to: pages.dashboard, label: 'Dashboard', icon: DashboardIcon },
  { to: pages.labs, label: 'Lab results', icon: FlaskConical },
  { to: pages.level, label: 'Level', icon: Milestone },
  { to: pages.settings, label: 'Settings', icon: SettingsIcon },
];

// #415: the Level menu's goal in plain words; the goal values themselves are entered on the page.
const levelGoal = 'Body and health habits';

// An app left open past midnight must not keep yesterday as "today".
const healthRefreshMs = 60_000;

/**
 * The server's state and date, read again every minute and whenever the page becomes visible again. React Query keeps
 * one read at a time, so a slow older answer cannot overwrite a newer one.
 */
function useServerHealth(): Health {
  const query = useQuery<string, Error>({
    queryKey: apiKey('/api/health'),
    queryFn: async ({ signal }) => {
      const data = await requestJson<{ today?: string }>('/api/health', { signal });
      if (!data.today) throw new Error('Cannot check the server status');
      return data.today;
    },
    refetchInterval: healthRefreshMs,
    refetchOnWindowFocus: 'always',
    // The next check is a minute away at most, and an outage should show at once.
    retry: false,
  });
  if (query.isError) return { state: 'error', message: query.error.message };
  return query.data === undefined ? { state: 'loading' } : { state: 'ok', today: query.data };
}

/** The old medication address opens the merged Clinic page, keeping a visit's ?visit= link (#379). */
function MedicationsRedirect() {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  params.set('view', 'medications');
  return <Navigate to={`${pages.visits}?${params.toString()}`} replace />;
}

function Page({
  title,
  description,
  health,
  children,
}: {
  title: string;
  description?: string;
  health: Health;
  children?: ReactNode;
}) {
  return (
    <section aria-labelledby="page-title" className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 id="page-title">{title}</h1>
        {description ? <p className="text-body text-muted-foreground">{description}</p> : null}
        {health.state === 'error' ? (
          <p role="alert" className="text-body-sm text-destructive">
            {healthText(health)}
          </p>
        ) : (
          <p role="status" className="text-caption text-muted-foreground">
            {healthText(health)}
          </p>
        )}
      </header>
      {children ?? (
        <EmptyState
          title="No features yet"
          description="Features are registered as GitHub issue cards and added one at a time."
        />
      )}
    </section>
  );
}

/**
 * The start page is the day log: "/" moves to today's record, in the browser and in the installed
 * app alike (#350, user decision 2026-11-26; it replaces the quick-entry launch of #329). Links made
 * when the dashboard lived at "/" ("/?period=month&date=...") keep working: they go to the dashboard.
 */
function Start({ health }: { health: Health }) {
  const { search } = useLocation();
  if (new URLSearchParams(search).has('period')) {
    return <Navigate to={`${pages.dashboard}${search}`} replace />;
  }
  return <TodayRedirect basePath={pages.daily} health={health} />;
}

/** Hands an error on, as without a data router: its own error screen is meant for developers. */
function Rethrow(): never {
  throw useRouteError();
}

/**
 * One route around the whole app, whose pages stay in `Routes`. Only a data router can hold back a navigation, which the
 * day needs for Back, the main menu and the search (#563).
 */
const createAppRouter = () =>
  createBrowserRouter([{ path: '*', element: <Routed />, errorElement: <Rethrow /> }]);

/** `queryClient` is for tests that start with data already loaded; the app makes its own. */
export function App({ queryClient: given }: { queryClient?: QueryClient } = {}) {
  // One cache per mounted app, with the shared defaults (ADR-0027).
  const [queryClient] = useState(() => given ?? createQueryClient());
  const [router] = useState(createAppRouter);
  // The router listens to the browser's history from the moment it is made.
  useEffect(() => () => router.dispose(), [router]);
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}

/** The page area: a page that is loading or failed takes its place there, not the whole app's (#533). */
function PageArea({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return (
    <PageBoundary path={pathname}>
      <Suspense
        fallback={
          <div role="status" aria-label="Loading the page">
            <Skeleton className="h-40 w-full" />
          </div>
        }
      >
        {children}
      </Suspense>
    </PageBoundary>
  );
}

function Routed() {
  const health = useServerHealth();
  // Fetch the other pages' chunks once the first screen has settled (#425).
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((run: () => void) => window.setTimeout(run, 2000));
    idle(() => void preloadPages());
  }, []);
  // Pages that start a record on today: undefined while asking, null when the server cannot say.
  const pageToday =
    health.state === 'ok' ? health.today : health.state === 'loading' ? undefined : null;
  return (
    <SignInGate>
      <FirstRunGuide>
        <AppShell
          appName="Diet, Sleep and Health Log"
          nav={nav}
          navigation="adaptive"
          actions={<AccountActions />}
          searchContent={searchContent}
        >
          <PageArea>
            <Routes>
              <Route
                path={pages.quick}
                element={<QuickEntryPage health={health} dailyPath={pages.daily} />}
              />
              <Route path={pages.start} element={<Start health={health} />} />
              <Route
                path={pages.daily}
                element={<TodayRedirect basePath={pages.daily} health={health} />}
              />
              <Route
                path={`${pages.daily}/:date`}
                element={<DailyPage basePath={pages.daily} health={health} />}
              />
              <Route
                path="/week"
                element={<Navigate to={`${pages.dashboard}?period=week`} replace />}
              />
              <Route
                path="/weeks"
                element={<Navigate to={`${pages.dashboard}?period=weeks12`} replace />}
              />
              <Route path={pages.dashboard} element={<ReportPage health={health} />} />
              <Route path={pages.visits} element={<ClinicPage today={pageToday} />} />
              <Route path={medicationsPagePath} element={<MedicationsRedirect />} />
              <Route path={pages.labs} element={<LabsPage />} />
              <Route path={pages.level} element={<LevelPage goal={levelGoal} />} />
              <Route
                path={pages.settings}
                element={
                  <Page title="Settings" health={health}>
                    <GoalsSettings />
                    <ExportCard />
                    <BackupCard />
                  </Page>
                }
              />
              <Route path="*" element={<Navigate to={pages.start} replace />} />
            </Routes>
          </PageArea>
        </AppShell>
        <Toaster />
      </FirstRunGuide>
    </SignInGate>
  );
}
