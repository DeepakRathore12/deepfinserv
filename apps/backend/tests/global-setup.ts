import knex from 'knex';
import { assertLocalTestDatabase } from '../src/config/db-guard';
import { migrationSource } from '../src/database/migrations';

/**
 * Fresh schema for every run: roll everything back, migrate, then seed products and sample lenders.
 * The rollback drops every table, so the guard runs first: it stops the run unless the target is a local
 * database named *_test or *_e2e.
 */
export default async function setup() {
  process.env.NODE_ENV = 'test';
  const url = process.env.TEST_DATABASE_URL ?? 'postgres://dk:dk@localhost:5432/dk_test';
  assertLocalTestDatabase(url, 'backend tests (TEST_DATABASE_URL)');
  const k = knex({ client: 'pg', connection: url, migrations: { migrationSource } });
  await k.migrate.rollback(undefined, true);
  await k.migrate.latest();
  const { seedProducts, seedSamples } = await import('../src/database/seeds');
  await seedProducts(k);
  await seedSamples(k);
  await k.destroy();
}
