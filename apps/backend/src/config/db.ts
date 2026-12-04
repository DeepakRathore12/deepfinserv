import knex, { type Knex } from 'knex';
import { assertNoConflictingSslParams, readOnlyConnectionOptions } from './db-guard';
import { env } from './env';

/**
 * Connection settings for the pg driver. `options` is only present for a read-only run (`--readonly-db`), where it
 * carries the PostgreSQL startup option that makes every session read-only. Otherwise the connection is exactly what
 * it was before: the URL from DATABASE_URL and the DATABASE_SSL choice, nothing else.
 *
 * TLS is either off (`ssl: false`) or `{ rejectUnauthorized: true }`: certificate chain and host name are always
 * verified. There is no `ca` option here on purpose. The trusted CA comes from NODE_EXTRA_CA_CERTS, which Node reads
 * when the process starts.
 */
export function buildConnection(cfg: {
  url: string;
  ssl: boolean;
  options?: string;
}): Knex.PgConnectionConfig {
  // The driver lets TLS parameters in the URL replace the ssl setting below, so with TLS on they are refused.
  if (cfg.ssl) assertNoConflictingSslParams(cfg.url, 'Database TLS (DATABASE_SSL=true)');
  return {
    connectionString: cfg.url,
    ssl: cfg.ssl ? { rejectUnauthorized: true } : false,
    ...(cfg.options ? { options: cfg.options } : {}),
  };
}

export const dbConfig: Knex.Config = {
  client: 'pg',
  connection: buildConnection({
    url: env.DATABASE_URL,
    ssl: env.DATABASE_SSL === 'true',
    options: readOnlyConnectionOptions(process.argv, process.env),
  }),
  pool: { min: 2, max: 10, idleTimeoutMillis: 30000 },
  acquireConnectionTimeout: 10000,
};

export const db = knex(dbConfig);
