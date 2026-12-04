import { createApp } from './app';
import { db } from './config/db';
import {
  describeDatabaseTarget,
  explainConnectionError,
  isReadOnlyRequested,
  isWorkstationRun,
} from './config/db-guard';
import { env } from './config/env';
import { logger } from './config/logger';

// On a developer machine, fail fast and clearly if the local database is not there. Nothing falls back to another
// database and nothing is created. Deployed processes keep their existing behaviour (the health check reports it).
if (isWorkstationRun(process.argv, process.env) && env.NODE_ENV !== 'test') {
  const target = describeDatabaseTarget(env.DATABASE_URL);
  try {
    await db.raw('select 1');
  } catch (err) {
    console.error(`\n[api] ${explainConnectionError(err, target)}\n`);
    process.exit(1);
  }
  const mode = isReadOnlyRequested(process.argv, process.env) ? ' (read-only sessions)' : '';
  console.log(`[api] database: ${target.host}:${target.port}/${target.database}${mode}`);
}

const server = createApp().listen(env.PORT, () => logger.info({ port: env.PORT }, 'API listening'));

/** Finish in-flight requests, then close the pool. PM2 sends SIGINT on reload. */
function shutdown(signal: string) {
  logger.info({ signal }, 'shutting down');
  server.close(async () => {
    await db.destroy();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
