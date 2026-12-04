import { describe, expect, it } from 'vitest';
import {
  ALLOW_REMOTE_FLAG,
  assertWorkstationDatabaseSafety,
  assertWriteCommandAllowed,
  isReadOnlyRequested,
  isWorkstationRun,
  READONLY_FLAG,
  READONLY_OPTION,
  readOnlyConnectionOptions,
  REMOTE_WRITE_ACK,
  remoteStagingBanner,
  STAGING_ACK,
  UnsafeDatabaseError,
  type WorkstationGuardResult,
} from '../src/config/db-guard';

/**
 * Offline tests with mocked configurations only. Every URL is fake (`.invalid` hosts, fake password) and nothing here
 * opens a connection.
 */
const SECRET = 'S3cr3t-pa55';
const STAGING_HOST = 'ss-stag-db.example.invalid';
const staging = `postgres://admin:${SECRET}@${STAGING_HOST}:5432/app_data`;
const local = 'postgres://localhost:5432/deepfinserv_dev';
const DIST_CLI = ['node', '/srv/app/dist/database/cli.js', 'migrate'];
const DIST_SERVER = ['node', '/srv/app/dist/server.js'];
const optIn = { DEV_REMOTE_DB_HOST: STAGING_HOST, DEV_REMOTE_DB_ACK: STAGING_ACK };

describe('*:prod package scripts count as workstation runs', () => {
  it.each(['migrate:prod', 'seed:prod', 'staff:create:prod'])(
    '%s is detected from the package manager',
    (event) => {
      expect(isWorkstationRun(DIST_CLI, { npm_lifecycle_event: event })).toBe(true);
    },
  );

  it('is also detected from the --local-dev flag the scripts now carry', () => {
    expect(isWorkstationRun([...DIST_CLI, '--local-dev'], {})).toBe(true);
  });

  it('leaves server runs alone (PM2, Docker and deploy.sh run node directly)', () => {
    expect(isWorkstationRun(DIST_CLI, {})).toBe(false);
    expect(isWorkstationRun(DIST_SERVER, {})).toBe(false);
    expect(isWorkstationRun(DIST_SERVER, { npm_lifecycle_event: 'start' })).toBe(false);
    expect(isWorkstationRun(DIST_CLI)).toBe(false);
  });

  it.each(['migrate:prod', 'seed:prod', 'staff:create:prod'])(
    '%s refuses a remote database from a workstation, with the password never shown',
    (event) => {
      const cfg = { NODE_ENV: 'development', DATABASE_URL: staging };
      expect(() => assertWorkstationDatabaseSafety(cfg, DIST_CLI, { npm_lifecycle_event: event })).toThrow(
        UnsafeDatabaseError,
      );
      try {
        assertWorkstationDatabaseSafety(cfg, DIST_CLI, { npm_lifecycle_event: event });
      } catch (e) {
        const msg = (e as Error).message;
        expect(msg).toContain('refusing to use remote database host');
        expect(msg).not.toContain(SECRET);
        expect(msg).not.toContain('admin');
      }
    },
  );

  it('refuses a production configuration even with the complete staging opt-in', () => {
    const cfg = { NODE_ENV: 'production', DATABASE_URL: staging };
    expect(() =>
      assertWorkstationDatabaseSafety(cfg, [...DIST_CLI, ALLOW_REMOTE_FLAG], {
        ...optIn,
        npm_lifecycle_event: 'migrate:prod',
      }),
    ).toThrow(/outside NODE_ENV=development/);
  });

  it('refuses a production-looking database even in development mode', () => {
    const cfg = { NODE_ENV: 'development', DATABASE_URL: `postgres://u:p@prod-db.example.invalid/app` };
    expect(() =>
      assertWorkstationDatabaseSafety(cfg, [...DIST_CLI, ALLOW_REMOTE_FLAG], {
        DEV_REMOTE_DB_HOST: 'prod-db.example.invalid',
        DEV_REMOTE_DB_ACK: STAGING_ACK,
        npm_lifecycle_event: 'migrate:prod',
      }),
    ).toThrow(/Production databases can never be used/);
  });

  it('still allows a local database', () => {
    const r = assertWorkstationDatabaseSafety({ NODE_ENV: 'development', DATABASE_URL: local }, DIST_CLI, {
      npm_lifecycle_event: 'seed:prod',
    });
    expect(r).toMatchObject({ applies: true, remote: false });
  });

  it('does not change a deployed server run, whatever it points at', () => {
    expect(
      assertWorkstationDatabaseSafety({ NODE_ENV: 'production', DATABASE_URL: staging }, DIST_SERVER, {}),
    ).toEqual({ applies: false });
  });
});

describe('write commands (migrate, seed, staff:create)', () => {
  const remote: WorkstationGuardResult = {
    applies: true,
    remote: true,
    target: { host: STAGING_HOST, port: '5432', database: 'app_data' },
  };
  const localRun: WorkstationGuardResult = {
    applies: true,
    remote: false,
    target: { host: 'localhost', port: '5432', database: 'deepfinserv_dev' },
  };
  const notWorkstation: WorkstationGuardResult = { applies: false };

  it.each(['migrate', 'seed', 'staff:create'])(
    '%s on the shared remote staging database needs the extra approval',
    (cmd) => {
      expect(() => assertWriteCommandAllowed(cmd, remote, [ALLOW_REMOTE_FLAG], optIn)).toThrow(
        /DEV_REMOTE_DB_WRITE_ACK/,
      );
      expect(() =>
        assertWriteCommandAllowed(cmd, remote, [ALLOW_REMOTE_FLAG], {
          ...optIn,
          DEV_REMOTE_DB_WRITE_ACK: 'yes',
        }),
      ).toThrow(UnsafeDatabaseError);
      expect(() =>
        assertWriteCommandAllowed(cmd, remote, [ALLOW_REMOTE_FLAG], {
          ...optIn,
          DEV_REMOTE_DB_WRITE_ACK: REMOTE_WRITE_ACK,
        }),
      ).not.toThrow();
    },
  );

  it('does not ask for the approval on a local database or a server run', () => {
    expect(() => assertWriteCommandAllowed('migrate', localRun, [], {})).not.toThrow();
    expect(() => assertWriteCommandAllowed('seed', notWorkstation, [], {})).not.toThrow();
  });

  it('lets read-only commands through, including against the remote opt-in', () => {
    expect(() => assertWriteCommandAllowed('status', remote, [ALLOW_REMOTE_FLAG], optIn)).not.toThrow();
    expect(() => assertWriteCommandAllowed(undefined, remote, [], optIn)).not.toThrow();
    expect(() => assertWriteCommandAllowed('rollback', remote, [], optIn)).not.toThrow(); // rollback has its own, stricter guard
  });

  it.each(['migrate', 'seed', 'staff:create'])('%s cannot run in a read-only session', (cmd) => {
    expect(() => assertWriteCommandAllowed(cmd, localRun, [READONLY_FLAG], {})).toThrow(/read-only session/);
    expect(() => assertWriteCommandAllowed(cmd, localRun, [], { DEV_DB_READONLY: '1' })).toThrow(
      /read-only session/,
    );
  });

  it('never prints the approval phrase, the host or a password', () => {
    try {
      assertWriteCommandAllowed('migrate', remote, [ALLOW_REMOTE_FLAG], optIn);
      throw new Error('expected a refusal');
    } catch (e) {
      const msg = (e as Error).message;
      expect(msg).not.toContain(REMOTE_WRITE_ACK);
      expect(msg).not.toContain(STAGING_HOST);
      expect(msg).not.toContain(SECRET);
    }
  });
});

describe('read-only mode', () => {
  it('is off unless requested', () => {
    expect(isReadOnlyRequested(['node', 'x.ts'], {})).toBe(false);
    expect(isReadOnlyRequested(['node', 'x.ts'], { DEV_DB_READONLY: '0' })).toBe(false);
    expect(readOnlyConnectionOptions(['node', 'x.ts'], {})).toBeUndefined();
    expect(readOnlyConnectionOptions(['node', 'x.ts'], { PGOPTIONS: '-c search_path=app' })).toBeUndefined();
  });

  it('is requested by the flag or by DEV_DB_READONLY=1', () => {
    expect(isReadOnlyRequested(['node', 'x.ts', READONLY_FLAG], {})).toBe(true);
    expect(isReadOnlyRequested(['node', 'x.ts'], { DEV_DB_READONLY: '1' })).toBe(true);
  });

  it('sends exactly the PostgreSQL read-only startup option', () => {
    expect(READONLY_OPTION).toBe('-c default_transaction_read_only=on');
    expect(readOnlyConnectionOptions(['node', 'x.ts', READONLY_FLAG], {})).toBe(READONLY_OPTION);
  });

  it('keeps any PGOPTIONS the developer already has', () => {
    expect(
      readOnlyConnectionOptions(['node', 'x.ts', READONLY_FLAG], { PGOPTIONS: '-c search_path=app' }),
    ).toBe(`-c search_path=app ${READONLY_OPTION}`);
  });

  it('does not weaken the guard: a remote database still needs the full opt-in', () => {
    const cfg = { NODE_ENV: 'development', DATABASE_URL: staging };
    const argv = ['node', 'C:/repo/apps/backend/src/server.ts', READONLY_FLAG];
    expect(() => assertWorkstationDatabaseSafety(cfg, argv, {})).toThrow(UnsafeDatabaseError);
    expect(() => assertWorkstationDatabaseSafety(cfg, argv, { DEV_DB_READONLY: '1' })).toThrow(
      UnsafeDatabaseError,
    );
    expect(() => assertWorkstationDatabaseSafety(cfg, argv, optIn)).toThrow(/--allow-remote-staging-db flag/);
    expect(assertWorkstationDatabaseSafety(cfg, [...argv, ALLOW_REMOTE_FLAG], optIn)).toMatchObject({
      applies: true,
      remote: true,
    });
  });
});

describe('startup banner', () => {
  const target = { host: STAGING_HOST, port: '5432', database: 'app_data' };

  it('says whether the session is read-only or read-write', () => {
    expect(remoteStagingBanner(target, { readOnly: true })).toContain('READ-ONLY');
    expect(remoteStagingBanner(target)).toContain('READ-WRITE');
    expect(remoteStagingBanner(target)).toContain('SHARED REMOTE STAGING DATABASE');
  });

  it('warns when TLS is off and says so when it is on', () => {
    expect(remoteStagingBanner(target, { tlsEnabled: false })).toContain('TLS: OFF');
    expect(remoteStagingBanner(target, { tlsEnabled: false })).toContain('not encrypted');
    expect(remoteStagingBanner(target, { tlsEnabled: true })).toContain('TLS: ON');
  });

  it('shows host and database only, never a user or password', () => {
    const banner = remoteStagingBanner(target, { readOnly: true, tlsEnabled: false });
    expect(banner).toContain(STAGING_HOST);
    expect(banner).not.toContain(SECRET);
    expect(banner).not.toContain('admin');
    expect(banner).not.toContain('postgres://');
  });
});
