import { db } from '../config/db';
import { describeDatabaseTarget, explainConnectionError } from '../config/db-guard';
import { env } from '../config/env';

/**
 * Usage: pnpm db:check. Shows which database this configuration points at and whether it answers.
 * It only runs `select 1`. The safety guards in config/env.ts run first, so a remote database is refused
 * (or announced with a warning) before any connection is made. Nothing is created, changed or deleted.
 */
async function main() {
  const target = describeDatabaseTarget(env.DATABASE_URL);
  console.log(`Environment : ${env.NODE_ENV}`);
  console.log(`Database    : ${target.host}:${target.port}/${target.database}`);
  try {
    await db.raw('select 1');
    console.log('Connection  : OK (read-only check)');
  } catch (err) {
    console.error(`Connection  : FAILED\n${explainConnectionError(err, target)}`);
    process.exitCode = 1;
  }
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.destroy());
