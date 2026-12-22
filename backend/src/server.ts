import { Pool } from 'pg';

import { createApp } from './app.js';
import { claudeEstimator } from './claude-call.js';
import { listenHost, sharedAuth } from './standard/auth.js';
import { createPool } from './standard/db.js';
import { accessFromEnv } from './user-scope.js';

const port = Number(process.env['PORT'] ?? 3103);
const pool = createPool(new Pool({ connectionString: process.env['DATABASE_URL'] }));
// The shared sign-in guards /api; without it the API listens on 127.0.0.1 only (project-standards#866, #898).
const auth = sharedAuth();
// With the sign-in on, who may use the API depends on whether the database role keeps users apart (#422).
const access = auth ? await accessFromEnv(pool) : undefined;
const server = createApp(pool, {
  auth,
  access,
  toolsPublicKey: process.env['AI_TOOLS_PUBLIC_KEY'],
  workoutMemoUrl: process.env['WORKOUT_MEMO_URL'],
  // Without ANTHROPIC_API_KEY on the server, typed foods with no stored match show "no estimate".
  estimator: claudeEstimator(),
}).listen(port, listenHost(auth !== undefined), () => console.log(`API http://localhost:${port}`));
process.on('SIGTERM', () =>
  server.close(() => {
    void pool.end();
  }),
);
