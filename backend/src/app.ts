import { meHandler } from '@sirloinbh/auth-client';
import express from 'express';
import type { Pool } from 'pg';
import { types } from 'pg';

import { tools } from './ai-tools.js';
import { backupRouter } from './backup.js';
import { bodyRouter } from './body.js';
import { checksRouter } from './checks.js';
import type { Estimator } from './claude-call.js';
import { contentSearchRouter } from './content-search.js';
import { daySummaryRouter } from './day-summary.js';
import { exportRouter } from './export.js';
import { foodsRouter } from './foods.js';
import { goalsRouter } from './goals.js';
import { intakeRouter } from './intake.js';
import { labsRouter } from './labs.js';
import { mealsRouter } from './meals.js';
import { medicationsRouter } from './medications.js';
import { remindersRouter } from './reminders.js';
import { reportRouter } from './report.js';
import { setInt8Parser } from './standard/db.js';
import { appCommit } from './standard/health.js';
import { errorHandler, notFound, requestLog, serviceDate } from './standard/http.js';
import { registerLevelRoutes } from './standard/level.js';
import { apiRateLimit } from './standard/rate-limit.js';
import { registerToolRoutes } from './standard/tools.js';
import { settingsHandlers } from './standard/user-settings.js';
import { symptomsRouter } from './symptoms.js';
import { rejectNul } from './text.js';
import { type Access, scopedPool, toolsAsCaller, userScope } from './user-scope.js';
import { visitsRouter } from './visits.js';
import { workoutMemoRouter } from './workout-memo.js';

// DATE columns stay YYYY-MM-DD strings so the service time zone never shifts them.
types.setTypeParser(1082, (value) => value);
// BIGINT ids come back as numbers, and a value above 2^53 throws instead of rounding (ADR-0025).
setInt8Parser(types);
// NUMERIC columns (grams, kilograms, kcal, lab values) come back as numbers: the SQL already names each column as
// the API does, so no row needs a mapper (#424). Every NUMERIC column here has at most 8 digits, far inside a double.
types.setTypeParser(1700, (value) => Number(value));

export function createApp(
  basePool: Pool,
  options: {
    today?: () => string;
    requestsPerMinute?: number;
    auth?: express.RequestHandler | undefined;
    /** Who may use the API while the database does not keep users apart (#422); see user-scope.ts. Unset: everyone. */
    access?: Access | undefined;
    /** shared-ai's public key (PEM); without it the AI tool routes are off (project-standards#711). */
    toolsPublicKey?: string | undefined;
    /** workout-memo's API address (WORKOUT_MEMO_URL); without it the daily screen says workout-memo cannot be reached (#333). */
    workoutMemoUrl?: string | undefined;
    workoutMemoFetch?: Parameters<typeof workoutMemoRouter>[1];
    /** Estimates the nutrients of a typed food (#382); without it such items show "no estimate". */
    estimator?: Estimator;
  } = {},
) {
  // "Today" follows the service time zone (Asia/Seoul), not the server clock's zone.
  const today = options.today ?? (() => serviceDate());
  // With the sign-in on, every request's queries run as the signed-in user (#422). A local run without sign-in
  // uses the plain pool.
  const pool = options.auth ? scopedPool(basePool) : basePool;
  const app = express();
  app.disable('x-powered-by');
  // project-standards#658: a request ID and one JSON log line for every request, first so a 401 has them too.
  app.use(requestLog);
  apiRateLimit(
    app,
    options.requestsPerMinute === undefined ? {} : { limitPerMinute: options.requestsPerMinute },
  );
  // The restore route reads its own, larger body (backup.ts), so this parser leaves it alone.
  const json = express.json({ limit: '256kb' });
  app.use((req, res, next) =>
    /^\/api\/backup\/restore\/?$/i.test(req.path) ? next() : json(req, res, next),
  );
  app.use(rejectNul);
  // #167: the shared sign-in guards every /api route except /api/health, before any route registers.
  if (options.auth) {
    app.use('/api', options.auth);
    app.use('/api', userScope(options.access));
  }
  app.get('/api/me', meHandler);
  app.get('/api/health', async (_req, res) => {
    await pool.query('SELECT 1');
    res.json({ ok: true, service: 'health-log', today: today(), commit: appCommit() });
  });
  app.use('/api/foods', foodsRouter(pool, today));
  app.use('/api/meals', mealsRouter(pool, options.estimator));
  app.use('/api/body', bodyRouter(pool));
  app.use('/api/intake', intakeRouter(pool, today));
  app.use('/api/symptoms', symptomsRouter(pool));
  app.use('/api/checks', checksRouter(pool));
  app.use('/api/day-summary', daySummaryRouter(pool));
  app.use('/api/goals', goalsRouter(pool, today));
  app.use('/api/report', reportRouter(pool));
  app.use('/api/visits', visitsRouter(pool));
  app.use('/api/labs', labsRouter(pool));
  app.use('/api/search', contentSearchRouter(pool));
  app.use('/api/export', exportRouter(pool));
  app.use('/api/backup', backupRouter(pool));
  app.use('/api/medications', medicationsRouter(pool, today));
  app.use('/api/reminders', remindersRouter(pool, today));
  app.use('/api/workout-memo', workoutMemoRouter(options.workoutMemoUrl, options.workoutMemoFetch));
  // #499: per-user time zone, weight unit and currency; `saved: false` tells the first-run guide to show.
  const settings = settingsHandlers(pool);
  app.get('/api/settings', settings.get);
  app.put('/api/settings', settings.put);
  // #415: the Level menu (central module, project-standards#1268).
  registerLevelRoutes(app, pool);
  // AI tools for shared-ai on /internal/tools: outside /api, so nginx never forwards them and the signed
  // call token, not the session, is the check. The token must name its tool and carry a jti (#822).
  registerToolRoutes(app, {
    app: 'health-log',
    tools: options.auth ? toolsAsCaller(tools, options.access) : tools,
    pool,
    publicKey: options.toolsPublicKey,
    requireBinding: true,
  });
  app.use('/api', notFound);
  app.use(errorHandler);
  return app;
}
