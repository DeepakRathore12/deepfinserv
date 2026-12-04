import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { STAGING_ACK } from '../src/config/db-guard';

/**
 * Starts the real entry points (as `pnpm dev`, `db:check` and `migrate:rollback` do) with an explicit, minimal
 * environment. No .env file is read and none of the URLs below point at a real server, so nothing can reach staging
 * or production. Passwords in the URLs are fake and must never appear in any output.
 */
const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = 'F4ke-Passw0rd-Never-Printed';
const key = Buffer.alloc(32, 9).toString('base64');

const baseEnv: Record<string, string> = {
  ...(process.env.PATH ? { PATH: process.env.PATH } : {}),
  ...(process.env.Path ? { Path: process.env.Path } : {}),
  ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
  DATA_ENCRYPTION_KEY: key,
  HASH_PEPPER: key,
  TOKEN_SECRET: key,
};

function run(script: string, env: Record<string, string>, ...args: string[]) {
  const r = spawnSync(process.execPath, ['--import', 'tsx', script, ...args], {
    cwd: backendDir,
    env: { ...baseEnv, ...env },
    encoding: 'utf8',
    timeout: 25_000,
  });
  const output = `${r.stdout}\n${r.stderr}`;
  expect(output, 'a password leaked into the output').not.toContain(SECRET);
  expect(output, 'a database URL with credentials leaked into the output').not.toMatch(
    /postgres(ql)?:\/\/[^\s/]*@/i,
  );
  return { code: r.status, output };
}

const CHECK = 'src/database/check.ts';
const ROLLBACK = ['src/database/cli.ts', 'rollback'] as const;

describe('local development entry points', () => {
  it('development with no database configured fails with the local setup instructions', () => {
    const r = run(CHECK, { NODE_ENV: 'development' });
    expect(r.code).not.toBe(0);
    expect(r.output).toContain('deepfinserv_dev');
    expect(r.output).toContain('No database is ever chosen for you');
  });

  it('refuses a remote staging-style URL and says how to configure the local database', () => {
    const r = run(CHECK, {
      NODE_ENV: 'development',
      DATABASE_URL: `postgres://admin:${SECRET}@ss-stag-db.example.invalid:5432/app_staging`,
    });
    expect(r.code).not.toBe(0);
    expect(r.output).toContain('refusing to use remote database host');
    expect(r.output).toContain('createdb deepfinserv_dev');
    expect(r.output).not.toContain('admin');
  });

  it('refuses a production-like URL, with or without the full staging opt-in', () => {
    const url = `postgres://admin:${SECRET}@prod-db.example.invalid:5432/deepfinserv_production`;
    const plain = run(CHECK, { NODE_ENV: 'development', DATABASE_URL: url });
    expect(plain.code).not.toBe(0);
    const withOptIn = run(
      CHECK,
      {
        NODE_ENV: 'development',
        DATABASE_URL: url,
        DEV_REMOTE_DB_HOST: 'prod-db.example.invalid',
        DEV_REMOTE_DB_ACK: STAGING_ACK,
      },
      '--allow-remote-staging-db',
    );
    expect(withOptIn.code).not.toBe(0);
    expect(withOptIn.output).toContain('Production databases can never be used');
  });

  it('refuses a connection-string host override and a multi-host list', () => {
    const override = run(CHECK, {
      NODE_ENV: 'development',
      DATABASE_URL: `postgres://admin:${SECRET}@localhost/deepfinserv_dev?host=db.example.invalid`,
    });
    expect(override.code).not.toBe(0);
    expect(override.output).toContain('query parameter');
    const multi = run(CHECK, {
      NODE_ENV: 'development',
      DATABASE_URL: `postgres://admin:${SECRET}@localhost,db.example.invalid/deepfinserv_dev`,
    });
    expect(multi.code).not.toBe(0);
    expect(multi.output).toContain('multi-host');
  });

  it('reports an unreachable local database clearly and does not fall back to anything', () => {
    const r = run(CHECK, {
      NODE_ENV: 'development',
      DATABASE_URL: 'postgres://dk:dk@127.0.0.1:1/deepfinserv_dev',
    });
    expect(r.code).not.toBe(0);
    expect(r.output).toContain('Cannot reach PostgreSQL at 127.0.0.1:1/deepfinserv_dev');
  });

  it('connects to a local database when it is available', () => {
    const url = process.env.TEST_DATABASE_URL ?? 'postgres://dk:dk@localhost:5432/dk_test';
    const r = run(CHECK, { NODE_ENV: 'development', DATABASE_URL: url });
    expect(r.output).toContain('Connection  : OK');
    expect(r.code).toBe(0);
  });

  it('shows the warning banner when the explicit staging opt-in is complete (host here does not exist)', () => {
    const r = run(
      CHECK,
      {
        NODE_ENV: 'development',
        DATABASE_URL: `postgres://admin:${SECRET}@ss-stag-db.example.invalid:5432/app_staging`,
        DATABASE_SSL: 'true', // a remote staging run must use verified TLS (Step 2H)
        DEV_REMOTE_DB_HOST: 'ss-stag-db.example.invalid',
        DEV_REMOTE_DB_ACK: STAGING_ACK,
      },
      '--allow-remote-staging-db',
    );
    expect(r.output).toContain('SHARED REMOTE STAGING DATABASE');
    expect(r.output).toContain('Connection  : FAILED'); // the host is not real, so nothing is reached
  });

  it('does not honour the opt-in variables without the command-line flag (as with plain pnpm dev)', () => {
    const r = run(CHECK, {
      NODE_ENV: 'development',
      DATABASE_URL: `postgres://admin:${SECRET}@ss-stag-db.example.invalid:5432/app_staging`,
      DEV_REMOTE_DB_HOST: 'ss-stag-db.example.invalid',
      DEV_REMOTE_DB_ACK: STAGING_ACK,
    });
    expect(r.code).not.toBe(0);
    expect(r.output).toContain('the --allow-remote-staging-db flag');
    expect(r.output).not.toContain('SHARED REMOTE STAGING DATABASE');
  });

  it('ignores the opt-in in test mode', () => {
    const r = run(
      CHECK,
      {
        NODE_ENV: 'test',
        DATABASE_URL: `postgres://admin:${SECRET}@ss-stag-db.example.invalid:5432/app_staging`,
        DEV_REMOTE_DB_HOST: 'ss-stag-db.example.invalid',
        DEV_REMOTE_DB_ACK: STAGING_ACK,
      },
      '--allow-remote-staging-db',
    );
    expect(r.code).not.toBe(0);
    expect(r.output).toContain('NODE_ENV=test');
    expect(r.output).not.toContain('SHARED REMOTE STAGING DATABASE');
  });
});

describe('destructive migration command', () => {
  it('refuses to roll back a remote database, before any connection is made', () => {
    const r = run(
      ROLLBACK[0],
      {
        NODE_ENV: 'development',
        DATABASE_URL: `postgres://admin:${SECRET}@ss-stag-db.example.invalid:5432/app_staging`,
        DATABASE_SSL: 'true',
        DEV_REMOTE_DB_HOST: 'ss-stag-db.example.invalid',
        DEV_REMOTE_DB_ACK: STAGING_ACK,
      },
      ROLLBACK[1],
      '--allow-remote-staging-db',
    );
    expect(r.code).not.toBe(0);
    expect(r.output).toContain('migrate rollback (destructive)');
    expect(r.output).not.toContain('Rolled back');
  });

  it('refuses to roll back a local database that is not named *_dev, *_test or *_e2e', () => {
    const r = run(
      ROLLBACK[0],
      { NODE_ENV: 'development', DATABASE_URL: 'postgres://dk:dk@localhost:5432/dk_finance' },
      ROLLBACK[1],
    );
    expect(r.code).not.toBe(0);
    expect(r.output).toContain('Only databases named *_dev, *_test or *_e2e');
  });
});

describe('write commands against a remote database', () => {
  const remoteUrl = `postgres://admin:${SECRET}@ss-stag-db.example.invalid:5432/app_data`;
  const optIn = { DEV_REMOTE_DB_HOST: 'ss-stag-db.example.invalid', DEV_REMOTE_DB_ACK: STAGING_ACK };
  const REMOTE = { NODE_ENV: 'development', DATABASE_URL: remoteUrl, DATABASE_SSL: 'true', ...optIn };

  it('migrate and seed refuse the shared staging database even with the complete staging opt-in', () => {
    for (const cmd of ['migrate', 'seed']) {
      const r = run('src/database/cli.ts', REMOTE, cmd, '--allow-remote-staging-db');
      expect(r.code, cmd).not.toBe(0);
      expect(r.output, cmd).toContain('DEV_REMOTE_DB_WRITE_ACK');
      expect(r.output, cmd).not.toMatch(/Batch|Already up to date|Products:/);
    }
  });

  it('staff:create refuses the shared staging database before it asks for a password', () => {
    const r = run(
      'src/database/create-staff.ts',
      { ...REMOTE, STAFF_PASSWORD: 'not-used-12345' },
      'someone@example.test',
      'Some One',
      'agent',
      '--allow-remote-staging-db',
    );
    expect(r.code).not.toBe(0);
    expect(r.output).toContain('DEV_REMOTE_DB_WRITE_ACK');
    expect(r.output).not.toContain('Staff user ready');
  });

  it('migrate, seed and staff:create cannot run in a read-only session', () => {
    const local = { NODE_ENV: 'development', DATABASE_URL: 'postgres://dk:dk@127.0.0.1:1/deepfinserv_dev' };
    for (const [script, args] of [
      ['src/database/cli.ts', ['migrate']],
      ['src/database/cli.ts', ['seed']],
      ['src/database/create-staff.ts', ['someone@example.test', 'Some One', 'agent']],
    ] as const) {
      const r = run(script, { ...local, STAFF_PASSWORD: 'not-used-12345' }, ...args, '--readonly-db');
      expect(r.code, script).not.toBe(0);
      expect(r.output, script).toContain('read-only session');
      expect(r.output, script).not.toContain('Cannot reach PostgreSQL'); // refused before any connection
    }
  });

  it('prints the read-only and TLS lines in the staging banner', () => {
    const r = run(
      CHECK,
      { NODE_ENV: 'development', DATABASE_URL: remoteUrl, DATABASE_SSL: 'true', ...optIn },
      '--allow-remote-staging-db',
      '--readonly-db',
    );
    expect(r.output).toContain('READ-ONLY');
    expect(r.output).toContain('TLS: ON');
    expect(r.output).not.toContain('TLS: OFF');
  });
});

describe('remote staging TLS enforcement (real entry points, fake host)', () => {
  const remoteUrl = `postgres://admin:${SECRET}@ss-stag-db.example.invalid:5432/app_data`;
  const optIn = { DEV_REMOTE_DB_HOST: 'ss-stag-db.example.invalid', DEV_REMOTE_DB_ACK: STAGING_ACK };
  const REMOTE = { NODE_ENV: 'development', DATABASE_URL: remoteUrl, ...optIn };
  const FLAG = '--allow-remote-staging-db';

  it('refuses a TLS-disabled connection even with the complete opt-in, before any connection or banner', () => {
    for (const ssl of [undefined, 'false']) {
      const r = run(CHECK, { ...REMOTE, ...(ssl ? { DATABASE_SSL: ssl } : {}) }, FLAG);
      expect(r.code, String(ssl)).not.toBe(0);
      expect(r.output).toContain('needs an encrypted, verified connection');
      expect(r.output).toContain('DATABASE_SSL=true');
      expect(r.output).not.toContain('SHARED REMOTE STAGING DATABASE');
      expect(r.output).not.toContain('Connection  :'); // no connection was attempted
      expect(r.output).not.toContain('ss-stag-db'); // the host is not repeated
    }
  });

  it('refuses it in read-only mode as well, and for the migration and staff commands', () => {
    expect(run(CHECK, REMOTE, FLAG, '--readonly-db').output).toContain(
      'needs an encrypted, verified connection',
    );
    expect(run('src/database/cli.ts', REMOTE, 'migrate', FLAG).output).toContain('encrypted, verified');
    expect(
      run('src/database/create-staff.ts', REMOTE, 'a@example.test', 'A', 'agent', FLAG).output,
    ).toContain('encrypted, verified');
  });

  it('refuses NODE_TLS_REJECT_UNAUTHORIZED=0 for a remote staging run and for any DATABASE_SSL=true run', () => {
    const remote = run(CHECK, { ...REMOTE, DATABASE_SSL: 'true', NODE_TLS_REJECT_UNAUTHORIZED: '0' }, FLAG);
    expect(remote.code).not.toBe(0);
    expect(remote.output).toContain('NODE_TLS_REJECT_UNAUTHORIZED=0');
    const local = run(CHECK, {
      NODE_ENV: 'development',
      DATABASE_URL: 'postgres://dk:dk@127.0.0.1:1/deepfinserv_dev',
      DATABASE_SSL: 'true',
      NODE_TLS_REJECT_UNAUTHORIZED: '0',
    });
    expect(local.code).not.toBe(0);
    expect(local.output).toContain('NODE_TLS_REJECT_UNAUTHORIZED=0');
  });

  it('refuses every unsafe TLS parameter in the URL when DATABASE_SSL=true', () => {
    for (const param of [
      'sslmode=no-verify',
      'sslmode=disable',
      'sslrootcert=/x/ca.pem',
      'uselibpqcompat=true',
    ]) {
      const r = run(CHECK, { ...REMOTE, DATABASE_URL: `${remoteUrl}?${param}`, DATABASE_SSL: 'true' }, FLAG);
      expect(r.code, param).not.toBe(0);
      expect(r.output, param).toContain('may not use the TLS query parameter');
      expect(r.output, param).toContain(param.split('=')[0]!);
      expect(r.output, param).not.toContain('/x/ca.pem');
      expect(r.output, param).not.toContain('Connection  :');
    }
  });

  it('accepts the complete, TLS-enabled opt-in, then explains an unreachable host without naming it', () => {
    const r = run(CHECK, { ...REMOTE, DATABASE_SSL: 'true' }, FLAG);
    expect(r.output).toContain('SHARED REMOTE STAGING DATABASE');
    expect(r.output).toContain('TLS: ON');
    expect(r.output).toContain('Connection  : FAILED');
    const failure = r.output.split('Connection  : FAILED')[1] ?? '';
    expect(failure).not.toContain('ss-stag-db');
    expect(failure).not.toContain('5432');
  });

  it('does not change local development: a local database works with and without DATABASE_SSL', () => {
    const url = process.env.TEST_DATABASE_URL ?? 'postgres://dk:dk@localhost:5432/dk_test';
    const r = run(CHECK, { NODE_ENV: 'development', DATABASE_URL: url, DATABASE_SSL: 'false' });
    expect(r.output).toContain('Connection  : OK');
  });
});
