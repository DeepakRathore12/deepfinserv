import { describe, expect, it } from 'vitest';
import { buildConnection } from '../src/config/db';
import {
  ALLOW_REMOTE_FLAG,
  assertNoConflictingSslParams,
  assertSecureDatabaseTls,
  assertWorkstationDatabaseSafety,
  describeDatabaseTarget,
  explainConnectionError,
  findUnsafeSslUrlParams,
  isConnectionError,
  READONLY_FLAG,
  READONLY_OPTION,
  STAGING_ACK,
  UNSAFE_SSL_URL_PARAMS,
  UnsafeDatabaseError,
} from '../src/config/db-guard';

/**
 * Step 2H: TLS enforcement. Pure unit tests with mocked configurations: no database, no network, no files.
 * Passwords, hosts and certificate paths below are fake and must never appear in a message.
 */
const SECRET = 'F4ke-Passw0rd-Never-Printed';
const HOST = 'ss-stag-db.example.invalid';
const base = `postgres://admin:${SECRET}@${HOST}:5432/app_data`;
const withParam = (p: string) => `${base}?${p}`;

const TS = ['node', 'src/server.ts'];
const OPT = [...TS, ALLOW_REMOTE_FLAG];
const optIn = { DEV_REMOTE_DB_HOST: HOST, DEV_REMOTE_DB_ACK: STAGING_ACK };
const remoteGuard = (url = base) =>
  assertWorkstationDatabaseSafety({ NODE_ENV: 'development', DATABASE_URL: url }, OPT, optIn);

function messageOf(fn: () => unknown): string {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(UnsafeDatabaseError);
    return (e as Error).message;
  }
  throw new Error('expected the call to throw');
}

function expectSecretFree(message: string) {
  expect(message).not.toContain(SECRET);
  expect(message).not.toMatch(/admin[:@]/);
  expect(message).not.toContain(HOST);
  expect(message).not.toMatch(/postgres(ql)?:\/\//i);
}

const PARAM_CASES: Array<[string, string]> = [
  ['sslmode', 'sslmode=no-verify'],
  ['sslmode', 'sslmode=disable'],
  ['sslmode', 'sslmode=require'],
  ['sslmode', 'sslmode=verify-full'],
  ['sslrootcert', 'sslrootcert=/secret/path/ca.pem'],
  ['sslcert', 'sslcert=/secret/path/client.pem'],
  ['sslkey', 'sslkey=/secret/path/client.key'],
  ['uselibpqcompat', 'uselibpqcompat=true'],
  ['ssl', 'ssl=no-verify'],
  ['ssl', 'ssl=0'],
  ['sslnegotiation', 'sslnegotiation=direct'],
  ['sslca', 'sslca=/secret/path/ca.pem'],
  ['sslcrl', 'sslcrl=/secret/path/crl.pem'],
  ['sslpassword', 'sslpassword=hunter2'],
  ['sslcompression', 'sslcompression=1'],
];

describe('unsafe TLS parameters in DATABASE_URL', () => {
  it('covers at least the five parameters named in the requirement', () => {
    for (const name of ['sslmode', 'sslrootcert', 'sslcert', 'sslkey', 'uselibpqcompat']) {
      expect(UNSAFE_SSL_URL_PARAMS).toContain(name);
    }
  });

  it.each(PARAM_CASES)('detects %s (%s) and reports its name only', (name, param) => {
    expect(findUnsafeSslUrlParams(withParam(param))).toEqual([name]);
    const message = messageOf(() => assertNoConflictingSslParams(withParam(param), 'Database TLS'));
    expect(message).toContain(name);
    expectSecretFree(message);
    expect(message).not.toContain('/secret/path');
    expect(message).not.toContain('hunter2');
    expect(message).not.toContain('no-verify');
  });

  it('detects the parameter in any letter case and among harmless ones', () => {
    expect(findUnsafeSslUrlParams(withParam('application_name=dk&SSLMODE=disable'))).toEqual(['sslmode']);
    expect(findUnsafeSslUrlParams(withParam('sslmode=disable&sslrootcert=x&uselibpqcompat=true'))).toEqual([
      'sslmode',
      'sslrootcert',
      'uselibpqcompat',
    ]);
  });

  it('accepts a clean URL, and harmless parameters', () => {
    expect(findUnsafeSslUrlParams(base)).toEqual([]);
    expect(findUnsafeSslUrlParams(withParam('application_name=dk&connect_timeout=5'))).toEqual([]);
    expect(() => assertNoConflictingSslParams(base, 'Database TLS')).not.toThrow();
    expect(findUnsafeSslUrlParams(undefined)).toEqual([]);
  });

  it('is not fooled by a password or path that merely contains the words', () => {
    expect(findUnsafeSslUrlParams('postgres://u:sslmode%3Dno-verify@h/db')).toEqual([]);
    expect(findUnsafeSslUrlParams('postgres://u:p@h/sslmode')).toEqual([]);
  });
});

describe('buildConnection with TLS on', () => {
  it.each(PARAM_CASES)('refuses %s (%s)', (_name, param) => {
    expect(() => buildConnection({ url: withParam(param), ssl: true })).toThrow(UnsafeDatabaseError);
  });

  it('never returns anything but verified TLS or no TLS', () => {
    expect(buildConnection({ url: base, ssl: true }).ssl).toEqual({ rejectUnauthorized: true });
    expect(buildConnection({ url: base, ssl: false }).ssl).toBe(false);
    const on = buildConnection({ url: base, ssl: true, options: READONLY_OPTION });
    expect(JSON.stringify(on)).not.toContain('"rejectUnauthorized":false');
    expect(on).not.toHaveProperty('ca');
  });

  it('leaves TLS-off connections exactly as before, parameters included (local and Docker databases)', () => {
    expect(() => buildConnection({ url: withParam('sslmode=disable'), ssl: false })).not.toThrow();
    expect(buildConnection({ url: 'postgres://dk:dk@db:5432/dk_finance', ssl: false })).toEqual({
      connectionString: 'postgres://dk:dk@db:5432/dk_finance',
      ssl: false,
    });
  });

  it('works for the usual managed-database URL once the parameters are gone', () => {
    const url = 'postgres://u:p@db-1.abc.ap-south-1.rds.amazonaws.com:5432/dk_finance';
    expect(buildConnection({ url, ssl: true })).toEqual({
      connectionString: url,
      ssl: { rejectUnauthorized: true },
    });
  });
});

describe('assertSecureDatabaseTls', () => {
  it('refuses a remote staging run without DATABASE_SSL=true, however the opt-in is completed', () => {
    for (const ssl of [undefined, 'false']) {
      const message = messageOf(() =>
        assertSecureDatabaseTls({ DATABASE_URL: base, DATABASE_SSL: ssl }, remoteGuard(), OPT, optIn),
      );
      expect(message).toContain('DATABASE_SSL=true');
      expect(message).toContain('NODE_EXTRA_CA_CERTS');
      expectSecretFree(message);
    }
  });

  it('accepts a remote staging run with DATABASE_SSL=true, including read-only mode', () => {
    expect(() =>
      assertSecureDatabaseTls({ DATABASE_URL: base, DATABASE_SSL: 'true' }, remoteGuard(), OPT, optIn),
    ).not.toThrow();
    expect(() =>
      assertSecureDatabaseTls(
        { DATABASE_URL: base, DATABASE_SSL: 'true' },
        remoteGuard(),
        [...OPT, READONLY_FLAG],
        {
          ...optIn,
        },
      ),
    ).not.toThrow();
  });

  it('refuses NODE_TLS_REJECT_UNAUTHORIZED=0 for remote staging and for any DATABASE_SSL=true run', () => {
    const env0 = { ...optIn, NODE_TLS_REJECT_UNAUTHORIZED: '0' };
    const remote = messageOf(() =>
      assertSecureDatabaseTls({ DATABASE_URL: base, DATABASE_SSL: 'true' }, remoteGuard(), OPT, env0),
    );
    expect(remote).toContain('NODE_TLS_REJECT_UNAUTHORIZED=0');
    expectSecretFree(remote);
    const deployed = messageOf(() =>
      assertSecureDatabaseTls(
        { DATABASE_URL: base, DATABASE_SSL: 'true' },
        { applies: false },
        ['node', 'dist/server.js'],
        {
          NODE_TLS_REJECT_UNAUTHORIZED: '0',
        },
      ),
    );
    expect(deployed).toContain('NODE_TLS_REJECT_UNAUTHORIZED=0');
  });

  it('does not touch other settings of NODE_TLS_REJECT_UNAUTHORIZED, or runs with TLS off on a local database', () => {
    const local = assertWorkstationDatabaseSafety(
      { NODE_ENV: 'development', DATABASE_URL: 'postgres://dk:dk@localhost:5432/deepfincorp_dev' },
      TS,
      {},
    );
    expect(() =>
      assertSecureDatabaseTls({ DATABASE_URL: base, DATABASE_SSL: 'true' }, remoteGuard(), OPT, {
        ...optIn,
        NODE_TLS_REJECT_UNAUTHORIZED: '1',
      }),
    ).not.toThrow();
    expect(() =>
      assertSecureDatabaseTls(
        { DATABASE_URL: 'postgres://dk:dk@localhost:5432/deepfincorp_dev', DATABASE_SSL: 'false' },
        local,
        TS,
        { NODE_TLS_REJECT_UNAUTHORIZED: '0' },
      ),
    ).not.toThrow();
  });

  it.each(PARAM_CASES)('refuses %s (%s) when DATABASE_SSL=true, on every kind of run', (_name, param) => {
    const url = withParam(param);
    expect(() =>
      assertSecureDatabaseTls({ DATABASE_URL: url, DATABASE_SSL: 'true' }, remoteGuard(url), OPT, optIn),
    ).toThrow(UnsafeDatabaseError);
    expect(() =>
      assertSecureDatabaseTls({ DATABASE_URL: url, DATABASE_SSL: 'true' }, { applies: false }, [
        'node',
        'dist/server.js',
      ]),
    ).toThrow(UnsafeDatabaseError);
  });

  it('refuses a TLS parameter for a deployed server (Docker or PM2) with DATABASE_SSL=true, secret-free', () => {
    const message = messageOf(() =>
      assertSecureDatabaseTls(
        { DATABASE_URL: withParam('sslmode=require'), DATABASE_SSL: 'true' },
        { applies: false },
        ['node', 'dist/server.js'],
        {},
      ),
    );
    expect(message).toContain('sslmode');
    expectSecretFree(message);
  });

  it('leaves the existing Docker database (TLS off, hostname "db") and local databases alone', () => {
    const docker = 'postgres://dk:dk@db:5432/dk_finance';
    expect(() =>
      assertSecureDatabaseTls(
        { DATABASE_URL: docker, DATABASE_SSL: 'false' },
        { applies: false },
        ['node', 'dist/server.js'],
        {},
      ),
    ).not.toThrow();
    expect(() =>
      assertSecureDatabaseTls({ DATABASE_URL: docker }, { applies: false }, ['node', 'dist/server.js'], {}),
    ).not.toThrow();
  });

  it('rejects an `options` parameter that would replace the read-only setting, only in read-only runs', () => {
    const url = withParam('options=-c%20default_transaction_read_only%3Doff');
    const ro = [...OPT, READONLY_FLAG];
    const message = messageOf(() =>
      assertSecureDatabaseTls({ DATABASE_URL: url, DATABASE_SSL: 'true' }, remoteGuard(url), ro, optIn),
    );
    expect(message).toContain('read-only');
    expectSecretFree(message);
    expect(message).not.toContain('default_transaction_read_only');
    expect(() =>
      assertSecureDatabaseTls({ DATABASE_URL: url, DATABASE_SSL: 'true' }, remoteGuard(url), OPT, optIn),
    ).not.toThrow();
    expect(() =>
      assertSecureDatabaseTls({ DATABASE_URL: url, DATABASE_SSL: 'true' }, remoteGuard(url), OPT, {
        ...optIn,
        DEV_DB_READONLY: '1',
      }),
    ).toThrow(UnsafeDatabaseError);
  });

  it('does not weaken the existing opt-in: an incomplete opt-in is still refused by the guard itself', () => {
    expect(() =>
      assertWorkstationDatabaseSafety({ NODE_ENV: 'development', DATABASE_URL: base }, TS, optIn),
    ).toThrow(/--allow-remote-staging-db flag/);
    expect(() =>
      assertWorkstationDatabaseSafety({ NODE_ENV: 'development', DATABASE_URL: base }, OPT, {
        DEV_REMOTE_DB_HOST: HOST,
      }),
    ).toThrow(/DEV_REMOTE_DB_ACK/);
    expect(() =>
      assertWorkstationDatabaseSafety({ NODE_ENV: 'production', DATABASE_URL: base }, OPT, optIn),
    ).toThrow(UnsafeDatabaseError);
  });
});

describe('explainConnectionError', () => {
  const remote = describeDatabaseTarget(base);
  const local = describeDatabaseTarget('postgres://dk:dk@127.0.0.1:5432/deepfincorp_dev');
  const withSecrets = (code: string) => ({ code, message: `failed for ${HOST} with ${SECRET}` });

  it.each([
    'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
    'SELF_SIGNED_CERT_IN_CHAIN',
    'DEPTH_ZERO_SELF_SIGNED_CERT',
    'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  ])('explains an untrusted certificate (%s) with the CA step, without the host', (code) => {
    const text = explainConnectionError(withSecrets(code), remote);
    expect(text).toContain(code);
    expect(text).toContain('NODE_EXTRA_CA_CERTS');
    expect(text).toContain('BEFORE starting Node');
    expect(text).toContain('Do not turn certificate verification off');
    expect(text).not.toContain(HOST);
    expect(text).not.toContain(SECRET);
    expect(text).not.toContain('5432');
  });

  it('explains a certificate for the wrong host name', () => {
    const text = explainConnectionError(withSecrets('ERR_TLS_CERT_ALTNAME_INVALID'), remote);
    expect(text).toContain('ERR_TLS_CERT_ALTNAME_INVALID');
    expect(text).toContain('exact host name');
    expect(text).toContain('Do not turn certificate verification off');
    expect(text).not.toContain(HOST);
    expect(text).not.toContain(SECRET);
  });

  it('explains an expired certificate and a server without TLS', () => {
    expect(explainConnectionError(withSecrets('CERT_HAS_EXPIRED'), remote)).toContain('expired');
    const noTls = new Error(`The server does not support SSL connections (${HOST})`);
    const text = explainConnectionError(noTls, remote);
    expect(text).toContain('does not offer');
    expect(text).not.toContain(HOST);
    expect(isConnectionError(noTls)).toBe(true);
  });

  it('gives remote guidance for ECONNREFUSED and ETIMEDOUT without naming host or port', () => {
    const refused = explainConnectionError(withSecrets('ECONNREFUSED'), remote);
    const timeout = explainConnectionError(withSecrets('ETIMEDOUT'), remote);
    expect(refused).toContain('ECONNREFUSED');
    expect(refused).toMatch(/firewall|security group/);
    expect(timeout).toContain('ETIMEDOUT');
    expect(timeout).toMatch(/VPN|network/);
    for (const text of [refused, timeout]) {
      expect(text).not.toContain(HOST);
      expect(text).not.toContain('5432');
      expect(text).not.toContain('app_data');
      expect(text).not.toContain(SECRET);
      expect(text).not.toContain('Start your local PostgreSQL');
    }
  });

  it('keeps the local messages (a local address is not sensitive)', () => {
    expect(explainConnectionError({ code: 'ECONNREFUSED' }, local)).toContain(
      'Cannot reach PostgreSQL at 127.0.0.1:5432/deepfincorp_dev. Start your local PostgreSQL server',
    );
    expect(explainConnectionError({ code: 'ETIMEDOUT' }, local)).toContain('127.0.0.1:5432');
    expect(explainConnectionError({ code: '3D000' }, local)).toContain('createdb deepfincorp_dev');
  });

  it('never exposes host, port, user or password for any code on a remote target', () => {
    for (const code of [
      'ENOTFOUND',
      '3D000',
      '28P01',
      '28000',
      'EAI_AGAIN',
      '',
      'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
      'ERR_TLS_CERT_ALTNAME_INVALID',
      'ECONNREFUSED',
      'ETIMEDOUT',
    ]) {
      const text = explainConnectionError(withSecrets(code), remote);
      expect(text, code).not.toContain(HOST);
      expect(text, code).not.toContain(SECRET);
      expect(text, code).not.toMatch(/admin[:@]/);
      expect(text, code).not.toContain(':5432');
    }
  });

  it('recognises the new connection errors so the CLI explains them', () => {
    for (const code of [
      'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
      'SELF_SIGNED_CERT_IN_CHAIN',
      'ERR_TLS_CERT_ALTNAME_INVALID',
      'ECONNREFUSED',
      'ETIMEDOUT',
    ]) {
      expect(isConnectionError({ code }), code).toBe(true);
    }
    expect(isConnectionError({ code: '23505' })).toBe(false);
    expect(isConnectionError(new Error('x'))).toBe(false);
  });
});
