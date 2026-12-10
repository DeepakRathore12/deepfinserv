import { describe, expect, it } from 'vitest';
import {
  assertDisposableLocalDatabase,
  assertLocalTestDatabase,
  assertTestModeDatabaseSafety,
  assertWorkstationDatabaseSafety,
  describeDatabaseTarget,
  explainConnectionError,
  isConnectionError,
  isWorkstationRun,
  remoteStagingBanner,
  STAGING_ACK,
  UnsafeDatabaseError,
} from '../src/config/db-guard';

const SECRET = 'S3cr3t-pa55';

describe('assertLocalTestDatabase', () => {
  it.each([
    ['postgres://dk:dk@localhost:5432/dk_test'],
    ['postgres://dk:dk@127.0.0.1:55432/dk_e2e'],
    ['postgresql://dk@[::1]:5432/finance_test'],
    ['postgres://dk:dk@LOCALHOST/dk_e2e'],
  ])('accepts a local disposable database: %s', (url) => {
    expect(() => assertLocalTestDatabase(url, 'ctx')).not.toThrow();
  });

  it.each([
    ['remote RDS-style host', `postgres://u:${SECRET}@db-1.abc.ap-south-1.rds.amazonaws.com:5432/app_test`],
    [
      'remote staging host with a test-looking name',
      `postgres://u:${SECRET}@stag-db.example.invalid/dk_test`,
    ],
    ['docker service name', `postgres://u:${SECRET}@db:5432/dk_test`],
    ['private network IP', `postgres://u:${SECRET}@10.0.0.5:5432/dk_test`],
    ['local host but real-looking database name', `postgres://u:${SECRET}@localhost:5432/dk_finance`],
    ['local host, staging database name', `postgres://u:${SECRET}@localhost:5432/app-staging-finance`],
    ['host override in query string', `postgres://u:${SECRET}@localhost/dk_test?host=db.example.com`],
    ['hostaddr override in query string', `postgres://u:${SECRET}@localhost/dk_test?hostaddr=10.0.0.5`],
    ['multi-host list', `postgres://u:${SECRET}@localhost,db.example.com/dk_test`],
    ['no host (unix socket)', `postgres:///dk_test?x=1`],
    ['wrong protocol', `mysql://u:${SECRET}@localhost/dk_test`],
    ['not a URL', `not a url ${SECRET}`],
    ['empty', ''],
  ])('refuses %s', (_name, url) => {
    expect(() => assertLocalTestDatabase(url, 'ctx')).toThrow(UnsafeDatabaseError);
  });

  it('refuses undefined', () => {
    expect(() => assertLocalTestDatabase(undefined, 'ctx')).toThrow(UnsafeDatabaseError);
  });

  it('never puts the password or user in an error message', () => {
    for (const url of [
      `postgres://admin:${SECRET}@db.example.com:5432/dk_test`,
      `postgres://admin:${SECRET}@localhost:5432/dk_finance`,
      `postgres://admin:${SECRET}@localhost/dk_test?host=x.example.com`,
      `postgres://admin:${SECRET}@@@bad host`,
    ]) {
      try {
        assertLocalTestDatabase(url, 'ctx');
        throw new Error('expected a refusal');
      } catch (e) {
        expect(e).toBeInstanceOf(UnsafeDatabaseError);
        const msg = (e as Error).message;
        expect(msg).not.toContain(SECRET);
        expect(msg).not.toContain('admin');
      }
    }
  });

  it('describes a target without credentials', () => {
    expect(describeDatabaseTarget(`postgres://u:${SECRET}@localhost:6543/x_test`)).toEqual({
      host: 'localhost',
      port: '6543',
      database: 'x_test',
    });
  });
});

describe('assertTestModeDatabaseSafety', () => {
  const remote = 'postgres://u:p@db.example.com:5432/dk_finance';
  const local = 'postgres://dk:dk@localhost:5432/dk_test';

  it('refuses NODE_ENV=test with a remote database', () => {
    expect(() => assertTestModeDatabaseSafety({ NODE_ENV: 'test', DATABASE_URL: remote })).toThrow(
      UnsafeDatabaseError,
    );
  });

  it('refuses OTP_ECHO=true with a remote database, even in development', () => {
    expect(() =>
      assertTestModeDatabaseSafety({ NODE_ENV: 'development', OTP_ECHO: 'true', DATABASE_URL: remote }),
    ).toThrow(UnsafeDatabaseError);
  });

  it('allows test mode and OTP echo with a local test database', () => {
    expect(() => assertTestModeDatabaseSafety({ NODE_ENV: 'test', DATABASE_URL: local })).not.toThrow();
    expect(() =>
      assertTestModeDatabaseSafety({ NODE_ENV: 'development', OTP_ECHO: 'true', DATABASE_URL: local }),
    ).not.toThrow();
  });

  it('does not restrict ordinary development or production configuration', () => {
    expect(() =>
      assertTestModeDatabaseSafety({ NODE_ENV: 'development', OTP_ECHO: 'false', DATABASE_URL: remote }),
    ).not.toThrow();
    expect(() =>
      assertTestModeDatabaseSafety({ NODE_ENV: 'production', DATABASE_URL: remote }),
    ).not.toThrow();
  });
});

describe('isWorkstationRun', () => {
  it('is true for TypeScript source runs and the --local-dev flag, false for built JavaScript', () => {
    expect(isWorkstationRun(['node', 'C:/repo/apps/backend/src/server.ts'])).toBe(true);
    expect(isWorkstationRun(['node', '/repo/apps/backend/src/database/cli.ts', 'migrate'])).toBe(true);
    expect(isWorkstationRun(['node', 'dist/server.js', '--local-dev'])).toBe(true);
    expect(isWorkstationRun(['node', 'dist/server.js'])).toBe(false);
    expect(isWorkstationRun(['node', '/app/dist/database/cli.js', 'migrate'])).toBe(false);
  });
});

describe('assertWorkstationDatabaseSafety', () => {
  const TS = ['node', '/repo/apps/backend/src/server.ts'];
  const OPT = [...TS, '--allow-remote-staging-db'];
  const local = 'postgres://localhost:5432/deepfincorp_dev';
  const staging = `postgres://u:${SECRET}@stag-db.example.invalid:5432/app_staging`;
  const optIn = { DEV_REMOTE_DB_HOST: 'stag-db.example.invalid', DEV_REMOTE_DB_ACK: STAGING_ACK };
  const dev = (url: string) => ({ NODE_ENV: 'development', DATABASE_URL: url });

  it('accepts a local development database', () => {
    expect(assertWorkstationDatabaseSafety(dev(local), TS, {})).toMatchObject({
      applies: true,
      remote: false,
    });
    expect(
      assertWorkstationDatabaseSafety(dev('postgres://u:p@127.0.0.1:5433/dk_test'), TS, {}),
    ).toMatchObject({
      applies: true,
      remote: false,
    });
  });

  it('does not apply to deployed processes (built JavaScript) or to test mode', () => {
    const prod = { NODE_ENV: 'production', DATABASE_URL: staging };
    expect(assertWorkstationDatabaseSafety(prod, ['node', 'dist/server.js'], {})).toEqual({ applies: false });
    expect(assertWorkstationDatabaseSafety({ NODE_ENV: 'test', DATABASE_URL: staging }, TS, {})).toEqual({
      applies: false,
    });
  });

  it.each([
    ['remote host', dev(`postgres://u:${SECRET}@db.example.invalid:5432/dk_finance`)],
    ['remote staging host without opt-in', dev(staging)],
    ['production-like host', dev(`postgres://u:${SECRET}@prod-db.example.invalid/dk_finance`)],
    ['multi-host list', dev(`postgres://u:${SECRET}@localhost,db.example.invalid/deepfincorp_dev`)],
    ['host override', dev(`postgres://u:${SECRET}@localhost/deepfincorp_dev?host=db.example.invalid`)],
    ['local host, production database name', dev(`postgres://u:${SECRET}@localhost/deepfincorp_production`)],
    ['local host, staging database name', dev(`postgres://u:${SECRET}@localhost/deepfincorp_staging`)],
    ['missing URL', { NODE_ENV: 'development', DATABASE_URL: undefined }],
  ])('refuses %s', (_n, cfg) => {
    expect(() => assertWorkstationDatabaseSafety(cfg, TS, {})).toThrow(UnsafeDatabaseError);
  });

  it('refuses a remote host in production mode, even with the full opt-in', () => {
    expect(() =>
      assertWorkstationDatabaseSafety({ NODE_ENV: 'production', DATABASE_URL: staging }, OPT, optIn),
    ).toThrow(UnsafeDatabaseError);
  });

  it('accepts the remote staging opt-in only when all three parts are present and exact', () => {
    expect(assertWorkstationDatabaseSafety(dev(staging), OPT, optIn)).toMatchObject({
      applies: true,
      remote: true,
    });
    const bad: Array<[string, readonly string[], Record<string, string | undefined>]> = [
      ['flag missing', TS, optIn],
      ['host variable missing', OPT, { DEV_REMOTE_DB_ACK: STAGING_ACK }],
      ['acknowledgement missing', OPT, { DEV_REMOTE_DB_HOST: optIn.DEV_REMOTE_DB_HOST }],
      ['wrong acknowledgement', OPT, { ...optIn, DEV_REMOTE_DB_ACK: 'yes' }],
      ['host not exactly equal', OPT, { ...optIn, DEV_REMOTE_DB_HOST: 'other.example.invalid' }],
      ['wildcard host', OPT, { ...optIn, DEV_REMOTE_DB_HOST: '*' }],
      ['variables without the flag', TS, optIn],
    ];
    for (const [name, argv, procEnv] of bad) {
      expect(() => assertWorkstationDatabaseSafety(dev(staging), argv, procEnv), name).toThrow(
        UnsafeDatabaseError,
      );
    }
  });

  it('never lets the opt-in reach a production-like or unmarked host', () => {
    const prodHost = `postgres://u:${SECRET}@db-prod.example.invalid/app_staging`;
    expect(() =>
      assertWorkstationDatabaseSafety(dev(prodHost), OPT, {
        ...optIn,
        DEV_REMOTE_DB_HOST: 'db-prod.example.invalid',
      }),
    ).toThrow(UnsafeDatabaseError);
    const prodDb = `postgres://u:${SECRET}@stag-db.example.invalid/app_production`;
    expect(() => assertWorkstationDatabaseSafety(dev(prodDb), OPT, optIn)).toThrow(UnsafeDatabaseError);
    const unmarked = `postgres://u:${SECRET}@db.example.invalid/app`;
    expect(() =>
      assertWorkstationDatabaseSafety(dev(unmarked), OPT, {
        ...optIn,
        DEV_REMOTE_DB_HOST: 'db.example.invalid',
      }),
    ).toThrow(UnsafeDatabaseError);
  });

  it('is not relaxed in test mode by the opt-in (test mode keeps its own stricter rule)', () => {
    expect(() => assertTestModeDatabaseSafety({ NODE_ENV: 'test', DATABASE_URL: staging })).toThrow(
      UnsafeDatabaseError,
    );
    expect(() => assertLocalTestDatabase(staging, 'ctx')).toThrow(UnsafeDatabaseError);
  });

  it('never puts secrets in messages or in the banner', () => {
    for (const [cfg, argv, procEnv] of [
      [dev(staging), TS, {}],
      [dev(staging), OPT, { DEV_REMOTE_DB_HOST: 'wrong.example.invalid' }],
      [dev(`postgres://admin:${SECRET}@localhost/deepfincorp_production`), TS, {}],
    ] as const) {
      try {
        assertWorkstationDatabaseSafety(cfg, argv, procEnv);
        throw new Error('expected a refusal');
      } catch (e) {
        expect(e).toBeInstanceOf(UnsafeDatabaseError);
        expect((e as Error).message).not.toContain(SECRET);
        expect((e as Error).message).not.toContain('admin');
        expect((e as Error).message).toContain('deepfincorp_dev');
      }
    }
    const banner = remoteStagingBanner(describeDatabaseTarget(staging));
    expect(banner).not.toContain(SECRET);
    expect(banner).toContain('WARNING');
  });
});

describe('assertDisposableLocalDatabase', () => {
  it.each([
    ['postgres://localhost:5432/deepfincorp_dev'],
    ['postgres://u:p@127.0.0.1/dk_test'],
    ['postgres://u:p@localhost/dk_e2e'],
  ])('allows destructive operations on %s', (url) => {
    expect(() => assertDisposableLocalDatabase(url, 'migrate rollback')).not.toThrow();
  });

  it.each([
    ['remote host with a _dev name', `postgres://u:${SECRET}@db.example.invalid/app_dev`],
    ['staging host', `postgres://u:${SECRET}@stag-db.example.invalid/app_staging`],
    ['production-like', `postgres://u:${SECRET}@prod-db.example.invalid/app_prod`],
    ['local, name without a disposable suffix', `postgres://u:${SECRET}@localhost/dk_finance`],
    ['local, production name', `postgres://u:${SECRET}@localhost/deepfincorp_production`],
    ['host override', `postgres://u:${SECRET}@localhost/app_dev?host=db.example.invalid`],
    ['empty', ''],
  ])('refuses destructive operations on %s', (_n, url) => {
    expect(() => assertDisposableLocalDatabase(url, 'migrate rollback')).toThrow(UnsafeDatabaseError);
  });

  it('names the operation and never leaks credentials', () => {
    try {
      assertDisposableLocalDatabase(
        `postgres://admin:${SECRET}@db.example.invalid/app_dev`,
        'migrate rollback',
      );
      throw new Error('expected a refusal');
    } catch (e) {
      const msg = (e as Error).message;
      expect(msg).toContain('migrate rollback');
      expect(msg).not.toContain(SECRET);
      expect(msg).not.toContain('admin');
    }
  });
});

describe('connection error explanations', () => {
  const target = { host: 'localhost', port: '5432', database: 'deepfincorp_dev' };
  it('explains the common failures without echoing driver messages', () => {
    expect(explainConnectionError({ code: 'ECONNREFUSED' }, target)).toContain('Start your local PostgreSQL');
    expect(explainConnectionError({ code: '3D000' }, target)).toContain('createdb deepfincorp_dev');
    expect(
      explainConnectionError({ code: '28P01', message: `password authentication failed ${SECRET}` }, target),
    ).not.toContain(SECRET);
    expect(isConnectionError({ code: 'ECONNREFUSED' })).toBe(true);
    expect(isConnectionError({ code: '23505' })).toBe(false);
    expect(isConnectionError(new Error('x'))).toBe(false);
  });
});
