import knex from 'knex';
import { dbConfig } from '../config/db';
import {
  ALLOW_REMOTE_FLAG,
  assertDisposableLocalDatabase,
  assertWorkstationDatabaseSafety,
  assertWriteCommandAllowed,
  describeDatabaseTarget,
  explainConnectionError,
  isConnectionError,
  LOCAL_DEV_FLAG,
  READONLY_FLAG,
} from '../config/db-guard';
import { env } from '../config/env';
import { migrationSource } from './migrations';
import { seedProducts, seedSamples } from './seeds';

/** Usage: cli migrate | rollback | seed [--samples] | status */
async function main() {
  const guardFlags = new Set([LOCAL_DEV_FLAG, ALLOW_REMOTE_FLAG, READONLY_FLAG]);
  const [cmd, ...flags] = process.argv.slice(2).filter((a) => !guardFlags.has(a));
  // Rolling back drops tables. It is only ever allowed on a disposable local database (*_dev, *_test, *_e2e).
  // This runs before any connection is made, in every environment, and has no override.
  if (cmd === 'rollback') assertDisposableLocalDatabase(env.DATABASE_URL, 'migrate rollback');
  // migrate and seed change a database. Against the shared remote staging database that needs an extra approval,
  // and neither can run in a read-only session. Checked before any connection is made.
  assertWriteCommandAllowed(
    cmd,
    assertWorkstationDatabaseSafety(env, process.argv, process.env),
    process.argv,
    process.env,
  );
  const k = knex({ ...dbConfig, migrations: { migrationSource, tableName: 'knex_migrations' } });
  try {
    if (cmd === 'migrate') {
      const [batch, names] = await k.migrate.latest();
      console.log(names.length ? `Batch ${batch}: ${names.join(', ')}` : 'Already up to date');
    } else if (cmd === 'rollback') {
      const [batch, names] = await k.migrate.rollback();
      console.log(names.length ? `Rolled back batch ${batch}: ${names.join(', ')}` : 'Nothing to roll back');
    } else if (cmd === 'status') {
      const [done, pending] = await k.migrate.list();
      console.log({
        done: done.map((d: { name: string }) => d.name),
        pending: pending.map((p: { file: string }) => p.file),
      });
    } else if (cmd === 'seed') {
      console.log(`Products: ${await seedProducts(k)}`);
      if (flags.includes('--samples')) {
        if (env.NODE_ENV === 'production') throw new Error('Sample lenders cannot be seeded in production');
        console.log(`Sample rate cards: ${await seedSamples(k)}`);
      }
    } else {
      console.log('Usage: cli migrate | rollback | status | seed [--samples]');
      process.exitCode = 1;
    }
  } finally {
    await k.destroy();
  }
}

main().catch((e) => {
  if (isConnectionError(e))
    console.error(explainConnectionError(e, describeDatabaseTarget(env.DATABASE_URL)));
  else console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
