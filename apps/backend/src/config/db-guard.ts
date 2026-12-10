/**
 * Database safety guards.
 *
 * Three rules, from strictest to loosest:
 *
 *  1. Test mode (NODE_ENV=test, OTP_ECHO=true, E2E, destructive test setup): a database on this machine whose name
 *     ends in _test or _e2e. No exceptions and no override.
 *  2. Destructive operations (migration rollback, truncate, schema reset): a database on this machine whose name
 *     ends in _dev, _test or _e2e. Never a remote database, whatever the environment.
 *  3. Local workstation runs (`pnpm dev`, migrate, seed, staff:create, `pnpm start`): a database on this machine.
 *     A remote staging database needs a separate, explicit, three-part opt-in (see assertWorkstationDatabaseSafety).
 *     Production is never reachable from a workstation run.
 *
 * Deployed processes (PM2 and Docker run `node dist/...`) are not workstation runs and are not changed by rule 3.
 *
 * This module is deliberately free of imports so it can run before configuration is loaded. Error messages never
 * contain the connection string, user or password.
 */

/** Hosts that are this machine. Anything else (RDS, a staging host, a docker service name) is refused. */
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/** A test database must be named so that nobody mistakes it for real data. */
const TEST_DB_NAME = /^[a-z0-9_]*_(test|e2e)$/i;
/** A database that may be dropped or rolled back. Development databases count, staging and production never do. */
const DISPOSABLE_DB_NAME = /^[a-z0-9_]*_(dev|test|e2e)$/i;

/** Words that mark a host or database name as belonging to a deployed environment. */
const PRODUCTION_MARKER = /(^|[_\-.])(prod|production|prd|live)([_\-.]|$)/i;
const STAGING_MARKER = /(^|[_\-.])(stag|staging|stg|uat)([_\-.]|$)/i;

/** Connection-string parameters that can silently redirect the connection to another host. */
const REDIRECTING_PARAMS = ['host', 'hostaddr', 'service', 'port', 'dbname', 'user'];

/**
 * Connection-string parameters that the pg driver lets replace the TLS setting built from DATABASE_SSL. With
 * DATABASE_SSL=true none of them may appear in DATABASE_URL: `sslmode=no-verify`, `uselibpqcompat=true&sslmode=require`
 * and `ssl=no-verify` switch certificate verification off, `sslmode=disable` and `ssl=0` switch TLS off, and the
 * others point at certificate files or change how TLS is negotiated, which bypasses NODE_EXTRA_CA_CERTS.
 */
export const UNSAFE_SSL_URL_PARAMS = [
  'sslmode',
  'sslrootcert',
  'sslcert',
  'sslkey',
  'uselibpqcompat',
  'ssl',
  'sslnegotiation',
  'sslca',
  'sslcrl',
  'sslpassword',
  'sslcompression',
] as const;

/** What the owner types, once, to confirm that a development run may use the shared staging database. */
export const STAGING_ACK = 'I_UNDERSTAND_THIS_WRITES_TO_STAGING';
export const ALLOW_REMOTE_FLAG = '--allow-remote-staging-db';
export const LOCAL_DEV_FLAG = '--local-dev';
/** Starts the API with every PostgreSQL session read-only, for browsing a shared database without writing to it. */
export const READONLY_FLAG = '--readonly-db';
/** The startup option that makes a PostgreSQL session read-only. Sent to the server in the connection handshake. */
export const READONLY_OPTION = '-c default_transaction_read_only=on';
/** Extra confirmation for commands that change a shared remote database (schema, seed data, staff accounts). */
export const REMOTE_WRITE_ACK = 'I_APPROVE_STAGING_SCHEMA_AND_SEED_CHANGES';
/** Commands that write to the database. */
const WRITE_COMMANDS = new Set(['migrate', 'seed', 'staff:create']);

export const LOCAL_DB_HELP =
  'Local development only connects to a PostgreSQL database on this machine. Create it with ' +
  '"createdb deepfincorp_dev", then set DATABASE_URL=postgres://localhost:5432/deepfincorp_dev in apps/backend/.env ' +
  '(add user:password@ before the host if your PostgreSQL needs a login). See README, "Local database".';

export class UnsafeDatabaseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsafeDatabaseError';
  }
}

export type DatabaseTarget = { host: string; port: string; database: string };

/** Host, port and database name only. Safe to log. */
export function describeDatabaseTarget(url: string): DatabaseTarget {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw new UnsafeDatabaseError('Refusing to use a database URL that cannot be parsed');
  }
  return {
    host: decodeURIComponent(u.hostname),
    port: u.port || '5432',
    database: decodeURIComponent(u.pathname.replace(/^\//, '')),
  };
}

/** Structural checks shared by every rule: valid postgres URL, single host, no host-redirecting parameters. */
function parseSingleHostUrl(url: string | undefined, context: string): { url: URL; target: DatabaseTarget } {
  if (!url) throw new UnsafeDatabaseError(`${context}: no database URL was provided`);
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw new UnsafeDatabaseError(`${context}: the database URL cannot be parsed`);
  }
  if (u.protocol !== 'postgres:' && u.protocol !== 'postgresql:') {
    throw new UnsafeDatabaseError(`${context}: only postgres:// database URLs are accepted`);
  }
  const redirect = REDIRECTING_PARAMS.filter((p) => u.searchParams.has(p));
  if (redirect.length > 0) {
    throw new UnsafeDatabaseError(
      `${context}: the database URL may not use the query parameter(s) ${redirect.join(', ')}`,
    );
  }
  if (u.hostname.includes(',') || u.host.includes(',')) {
    throw new UnsafeDatabaseError(`${context}: multi-host database URLs are not accepted`);
  }
  return { url: u, target: describeDatabaseTarget(url) };
}

function requireLoopback(target: DatabaseTarget, context: string, hint = '') {
  if (!LOOPBACK_HOSTS.has(target.host.toLowerCase())) {
    throw new UnsafeDatabaseError(
      `${context}: refusing to use database host "${target.host}". Only localhost, 127.0.0.1 or ::1 are accepted.${hint}`,
    );
  }
}

/**
 * Rule 1. Throws unless `url` points at a loopback PostgreSQL database whose name ends in `_test` or `_e2e`.
 * `context` names the caller (for example "E2E" or "test mode") for the error message.
 */
export function assertLocalTestDatabase(url: string | undefined, context: string): DatabaseTarget {
  const { target } = parseSingleHostUrl(url, context);
  requireLoopback(target, context, ' Test mode only runs against a disposable local database.');
  if (!TEST_DB_NAME.test(target.database)) {
    throw new UnsafeDatabaseError(
      `${context}: refusing to use database "${target.database}". The name of a test database must end in _test or _e2e.`,
    );
  }
  return target;
}

/**
 * Rule 2. Call before anything that drops tables, rolls back migrations, truncates or resets data.
 * Requires a loopback host and a database name ending in _dev, _test or _e2e. There is no override.
 */
export function assertDisposableLocalDatabase(url: string | undefined, operation: string): DatabaseTarget {
  const context = `${operation} (destructive)`;
  const { target } = parseSingleHostUrl(url, context);
  requireLoopback(target, context, ' Destructive operations never run against a remote database.');
  if (!DISPOSABLE_DB_NAME.test(target.database)) {
    throw new UnsafeDatabaseError(
      `${context}: refusing to use database "${target.database}". Only databases named *_dev, *_test or *_e2e on this machine may be reset.`,
    );
  }
  return target;
}

/**
 * Test-mode rule (rule 1) applied while configuration loads. The API refuses to start in test mode, or with
 * OTP echo (which returns one-time codes in responses), unless its database is a local disposable one.
 * Nothing in the process environment can relax this.
 */
export function assertTestModeDatabaseSafety(cfg: {
  NODE_ENV?: string;
  OTP_ECHO?: string;
  DATABASE_URL?: string;
}): void {
  const testMode = cfg.NODE_ENV === 'test';
  const echo = cfg.OTP_ECHO === 'true';
  if (!testMode && !echo) return;
  const why = testMode ? 'NODE_ENV=test' : 'OTP_ECHO=true';
  assertLocalTestDatabase(cfg.DATABASE_URL, why);
}

/**
 * True for runs started from a developer's machine: anything run from TypeScript source (`tsx`, as used by
 * `pnpm dev`, `migrate`, `seed`, `staff:create`) or started with --local-dev (as `pnpm start` does).
 * Deployed processes run the built JavaScript (`node dist/server.js`) and are not workstation runs.
 */
export function isWorkstationRun(
  argv: readonly string[],
  procEnv: Record<string, string | undefined> = {},
): boolean {
  return (
    argv.includes(LOCAL_DEV_FLAG) ||
    /\.(ts|mts|cts)$/i.test(argv[1] ?? '') ||
    // The "*:prod" package scripts (migrate:prod, seed:prod, staff:create:prod) run built code but are started by a
    // package manager on a developer machine. Servers run "node dist/..." directly (deploy.sh, Docker, PM2).
    /:prod$/.test(procEnv.npm_lifecycle_event ?? '')
  );
}

export type WorkstationGuardResult =
  | { applies: false }
  | { applies: true; remote: false; target: DatabaseTarget }
  | { applies: true; remote: true; target: DatabaseTarget };

/**
 * Rule 3. For a workstation run (see isWorkstationRun) the database must be on this machine and must not be named
 * like a staging or production database. Test mode is handled by rule 1 and is not affected by anything here.
 *
 * Remote staging opt-in. All three parts are required, and none can come from `.env` alone or from the default scripts:
 *   - the command-line flag --allow-remote-staging-db (only the `dev:remote-staging` script passes it),
 *   - DEV_REMOTE_DB_HOST set to the exact host of the database (no wildcards, never a loopback name),
 *   - DEV_REMOTE_DB_ACK set to the acknowledgement phrase.
 * It is only honoured with NODE_ENV=development, only for a host or database name that carries a staging marker
 * and no production marker, and never in test mode. Production cannot be reached this way.
 */
export function assertWorkstationDatabaseSafety(
  cfg: { NODE_ENV?: string; DATABASE_URL?: string },
  argv: readonly string[],
  procEnv: Record<string, string | undefined>,
): WorkstationGuardResult {
  if (cfg.NODE_ENV === 'test' || !isWorkstationRun(argv, procEnv)) return { applies: false };

  const context = 'Local development';
  const { target } = parseSingleHostUrl(cfg.DATABASE_URL, context);
  const isLocal = LOOPBACK_HOSTS.has(target.host.toLowerCase());

  if (isLocal) {
    if (PRODUCTION_MARKER.test(target.database) || STAGING_MARKER.test(target.database)) {
      throw new UnsafeDatabaseError(
        `${context}: refusing to use database "${target.database}" because its name looks like a staging or production ` +
          `database. ${LOCAL_DB_HELP}`,
      );
    }
    return { applies: true, remote: false, target };
  }

  // A remote database from a workstation. Explain first, then see whether the explicit opt-in is complete.
  const refuse = (extra: string): never => {
    throw new UnsafeDatabaseError(
      `${context}: refusing to use remote database host "${target.host}". ${LOCAL_DB_HELP} ${extra}`.trim(),
    );
  };

  if (cfg.NODE_ENV !== 'development') {
    return refuse('A workstation run can never use a remote database outside NODE_ENV=development.');
  }
  if (PRODUCTION_MARKER.test(target.host) || PRODUCTION_MARKER.test(target.database)) {
    return refuse('Production databases can never be used from a workstation run.');
  }

  const wantsRemote =
    argv.includes(ALLOW_REMOTE_FLAG) ||
    procEnv.DEV_REMOTE_DB_HOST !== undefined ||
    procEnv.DEV_REMOTE_DB_ACK !== undefined;
  if (!wantsRemote) return refuse('');

  const missing: string[] = [];
  if (!argv.includes(ALLOW_REMOTE_FLAG))
    missing.push(`the ${ALLOW_REMOTE_FLAG} flag (use "pnpm --filter @dk/backend dev:remote-staging")`);
  if (!procEnv.DEV_REMOTE_DB_HOST) missing.push('DEV_REMOTE_DB_HOST set to the exact database host');
  else if (procEnv.DEV_REMOTE_DB_HOST.trim().toLowerCase() !== target.host.toLowerCase()) {
    missing.push('a DEV_REMOTE_DB_HOST that exactly equals the database host');
  }
  if (procEnv.DEV_REMOTE_DB_ACK !== STAGING_ACK)
    missing.push('DEV_REMOTE_DB_ACK set to the acknowledgement phrase in the README');
  if (missing.length > 0)
    return refuse(`The remote staging opt-in is incomplete. It also needs: ${missing.join('; ')}.`);

  if (!STAGING_MARKER.test(target.host) && !STAGING_MARKER.test(target.database)) {
    return refuse(
      'The opt-in only works for a host or database name that is marked as staging (for example contains "stag").',
    );
  }
  return { applies: true, remote: true, target };
}

/** Names (from `names`) that appear as query parameters of the URL, in any letter case. Never returns values. */
function presentParams(url: string | undefined, names: readonly string[]): string[] {
  if (!url) return [];
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return []; // an unparsable URL is reported by the structural checks, not here
  }
  const present = new Set([...u.searchParams.keys()].map((k) => k.toLowerCase()));
  return names.filter((n) => present.has(n));
}

/** The TLS-related query parameters present in a database URL. Names only, never values. */
export function findUnsafeSslUrlParams(url: string | undefined): string[] {
  return presentParams(url, UNSAFE_SSL_URL_PARAMS);
}

/**
 * Throws when a database URL carries a TLS parameter. Used wherever TLS is requested (DATABASE_SSL=true), so the URL
 * can never silently override certificate verification. The message lists parameter names only.
 */
export function assertNoConflictingSslParams(url: string | undefined, context: string): void {
  const found = findUnsafeSslUrlParams(url);
  if (found.length === 0) return;
  throw new UnsafeDatabaseError(
    `${context}: the database URL may not use the TLS query parameter(s) ${found.join(', ')}. The driver would let ` +
      'them override certificate verification. Remove them from DATABASE_URL: DATABASE_SSL=true already verifies the ' +
      'certificate and the host name, and the trusted CA comes from NODE_EXTRA_CA_CERTS (set in the shell before ' +
      'Node starts).',
  );
}

/**
 * TLS policy, checked while configuration loads (after the workstation guard).
 *  - A remote staging run from a workstation must have DATABASE_SSL=true. It cannot be unencrypted.
 *  - With DATABASE_SSL=true (any run): NODE_TLS_REJECT_UNAUTHORIZED=0 is refused, because it turns certificate
 *    verification off for every TLS connection in the process; and the URL may not carry TLS parameters
 *    (see UNSAFE_SSL_URL_PARAMS).
 *  - With read-only sessions requested, the URL may not carry `options`, which the driver lets replace the read-only
 *    startup option.
 * The driver is always given `rejectUnauthorized: true` or no TLS at all (see buildConnection). Messages never
 * contain the URL, user, password or host.
 */
export function assertSecureDatabaseTls(
  cfg: { DATABASE_URL?: string; DATABASE_SSL?: string },
  guard: WorkstationGuardResult,
  argv: readonly string[],
  procEnv: Record<string, string | undefined> = {},
): void {
  const tlsOn = cfg.DATABASE_SSL === 'true';
  const context = 'Database TLS';

  if (guard.applies && guard.remote && !tlsOn) {
    throw new UnsafeDatabaseError(
      `${context}: a remote staging database needs an encrypted, verified connection. Set DATABASE_SSL=true and make ` +
        'Node trust the database CA with NODE_EXTRA_CA_CERTS (set in the shell before starting; it has no effect from ' +
        '.env). The remote staging opt-in does not allow an unencrypted connection. See README, "Remote database ' +
        'over TLS".',
    );
  }
  if ((tlsOn || (guard.applies && guard.remote)) && procEnv.NODE_TLS_REJECT_UNAUTHORIZED?.trim() === '0') {
    throw new UnsafeDatabaseError(
      `${context}: NODE_TLS_REJECT_UNAUTHORIZED=0 turns off certificate verification for every TLS connection in ` +
        'this process, including the database. Remove it from the environment and trust the database CA with ' +
        'NODE_EXTRA_CA_CERTS instead.',
    );
  }
  if (tlsOn) assertNoConflictingSslParams(cfg.DATABASE_URL, `${context} (DATABASE_SSL=true)`);
  if (isReadOnlyRequested(argv, procEnv) && presentParams(cfg.DATABASE_URL, ['options']).length > 0) {
    throw new UnsafeDatabaseError(
      `${context}: the database URL may not use the query parameter options in a read-only session. The driver would ` +
        'let it replace the read-only setting. Remove it from DATABASE_URL.',
    );
  }
}

/** True when this run asked for read-only database sessions (`--readonly-db`, or DEV_DB_READONLY=1). */
export function isReadOnlyRequested(
  argv: readonly string[],
  procEnv: Record<string, string | undefined> = {},
): boolean {
  return argv.includes(READONLY_FLAG) || procEnv.DEV_DB_READONLY === '1';
}

/**
 * The PostgreSQL startup options for this run: the read-only option when requested (appended to any PGOPTIONS the
 * developer already has), otherwise undefined so the client keeps its normal behaviour. The option travels in the
 * connection handshake, so no SQL is run to set it. It is a safety net, not a security boundary: a session that
 * deliberately issues SET default_transaction_read_only = off can undo it, and the application never does.
 */
export function readOnlyConnectionOptions(
  argv: readonly string[],
  procEnv: Record<string, string | undefined> = {},
): string | undefined {
  if (!isReadOnlyRequested(argv, procEnv)) return undefined;
  return [procEnv.PGOPTIONS?.trim(), READONLY_OPTION].filter(Boolean).join(' ');
}

/**
 * Extra checks for commands that write (migrate, seed, staff:create). They run before any connection is made.
 *  - They cannot run in a read-only session, because they would only fail halfway.
 *  - Against the shared remote staging database (an opt-in run) they also need REMOTE_WRITE_ACK, so the three-part
 *    opt-in that lets the API browse and test the app is not enough to change the schema or add accounts there.
 * Read-only commands such as `status` and unknown commands pass through unchanged.
 */
export function assertWriteCommandAllowed(
  command: string | undefined,
  guard: WorkstationGuardResult,
  argv: readonly string[],
  procEnv: Record<string, string | undefined> = {},
): void {
  if (!command || !WRITE_COMMANDS.has(command)) return;
  if (isReadOnlyRequested(argv, procEnv)) {
    throw new UnsafeDatabaseError(
      `"${command}" writes to the database and cannot run in a read-only session. Remove ${READONLY_FLAG} ` +
        '(and DEV_DB_READONLY) to run it.',
    );
  }
  if (guard.applies && guard.remote && procEnv.DEV_REMOTE_DB_WRITE_ACK !== REMOTE_WRITE_ACK) {
    throw new UnsafeDatabaseError(
      `"${command}" would change the shared remote staging database (schema, seed data or staff accounts). ` +
        `The staging opt-in is not enough for that. It also needs DEV_REMOTE_DB_WRITE_ACK set to the approval ` +
        'phrase in the README, and an explicit decision from the owner.',
    );
  }
}

export type BannerOptions = { readOnly?: boolean; tlsEnabled?: boolean };

/** Banner printed to stderr when a development run is allowed to use the remote staging database. */
export function remoteStagingBanner(target: DatabaseTarget, options: BannerOptions = {}): string {
  const bar = '!'.repeat(78);
  return [
    '',
    bar,
    '!!  WARNING: THIS DEVELOPMENT RUN IS CONNECTED TO A SHARED REMOTE STAGING DATABASE  !!',
    `!!  Host: ${target.host}   Database: ${target.database}`,
    options.readOnly
      ? '!!  Mode: READ-ONLY sessions. Reads work; writes will fail (sign-in, apply, callbacks).  !!'
      : '!!  Mode: READ-WRITE. Anything you create, change or delete here is real staging data.  !!',
    '!!  Do not run tests, seeds with samples, or experiments. Stop with Ctrl+C.        !!',
    options.tlsEnabled === false
      ? '!!  TLS: OFF (DATABASE_SSL is not "true"). This connection is not encrypted.        !!'
      : '!!  TLS: ON (DATABASE_SSL=true).                                                    !!',
    bar,
    '',
  ].join('\n');
}

/** Node TLS errors where the server certificate is signed by a CA that this process does not trust. */
const UNTRUSTED_CERT_CODES = new Set([
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'UNABLE_TO_GET_ISSUER_CERT',
]);
const EXPIRED_CERT_CODES = new Set(['CERT_HAS_EXPIRED', 'CERT_NOT_YET_VALID']);
const CONNECTION_CODES = new Set([
  'ECONNREFUSED',
  'ETIMEDOUT',
  'ENOTFOUND',
  '3D000',
  '28P01',
  '28000',
  'ERR_TLS_CERT_ALTNAME_INVALID',
  ...UNTRUSTED_CERT_CODES,
  ...EXPIRED_CERT_CODES,
]);

function errorCode(err: unknown): string {
  return typeof err === 'object' && err && 'code' in err ? String((err as { code: unknown }).code) : '';
}

/** pg reports a server without TLS support as a plain error with this text and no code. */
function serverLacksTls(err: unknown): boolean {
  return err instanceof Error && /server does not support SSL connections/i.test(err.message);
}

/** True for errors that mean the database cannot be reached or opened, as opposed to a bad query. */
export function isConnectionError(err: unknown): boolean {
  return CONNECTION_CODES.has(errorCode(err)) || serverLacksTls(err);
}

/**
 * A short, secret-free explanation for a failed database connection, with the next step to take.
 * For a database on this machine the message names host, port and database (a local address is not sensitive). For any
 * other host it names neither the host nor the port, only what to check. It never includes the user, password, URL or
 * the driver's own message text.
 */
export function explainConnectionError(err: unknown, target: DatabaseTarget): string {
  const code = errorCode(err);
  const local = LOOPBACK_HOSTS.has(target.host.toLowerCase());
  const where = `${target.host}:${target.port}/${target.database}`;
  const neverDisable =
    'Do not turn certificate verification off (no sslmode=no-verify, no NODE_TLS_REJECT_UNAUTHORIZED=0).';

  if (UNTRUSTED_CERT_CODES.has(code)) {
    return (
      `The database server's TLS certificate is signed by a certificate authority that Node.js does not trust (${code}). ` +
      'Get the CA certificate file (PEM) from whoever runs the database, then set NODE_EXTRA_CA_CERTS to its full path ' +
      'in the shell BEFORE starting Node (it has no effect from .env), for example in PowerShell: ' +
      '$env:NODE_EXTRA_CA_CERTS = "C:\\certs\\database-ca.pem". ' +
      neverDisable
    );
  }
  if (code === 'ERR_TLS_CERT_ALTNAME_INVALID') {
    return (
      "The database server's TLS certificate does not list the host name used in DATABASE_URL " +
      '(ERR_TLS_CERT_ALTNAME_INVALID). Connect with the exact host name that is on the certificate (a provider ' +
      'endpoint name, not an IP address or a custom alias), or ask the administrator for a certificate that names ' +
      `your host. ${neverDisable}`
    );
  }
  if (EXPIRED_CERT_CODES.has(code)) {
    return (
      `The database server's TLS certificate is expired or not valid yet (${code}). Check this computer's clock, ` +
      `then ask the database administrator to renew the certificate. ${neverDisable}`
    );
  }
  if (serverLacksTls(err)) {
    return (
      'DATABASE_SSL=true needs TLS, but the database server does not offer it. Ask the database administrator to ' +
      'enable TLS on the server. For a shared database do not switch DATABASE_SSL off to get around this.'
    );
  }

  switch (code) {
    case 'ECONNREFUSED':
      return local
        ? `Cannot reach PostgreSQL at ${where}. Start your local PostgreSQL server, or check the host and port in DATABASE_URL.`
        : 'The database server refused the connection (ECONNREFUSED). Check the port in DATABASE_URL, that the ' +
            'database is running, and that its firewall or security group allows this computer (VPN or IP allow-list).';
    case 'ETIMEDOUT':
      return local
        ? `Timed out reaching PostgreSQL at ${where}. Check the host and port in DATABASE_URL.`
        : 'The connection to the database server timed out (ETIMEDOUT). Check that you are on the right network ' +
            'or VPN, that the host and port in DATABASE_URL are correct, and that the firewall or security group ' +
            'allows this computer.';
    case 'ENOTFOUND':
      return local
        ? `The database host "${target.host}" was not found. Check DATABASE_URL.`
        : 'The database host name could not be resolved (ENOTFOUND). Check the host in DATABASE_URL, your network ' +
            'connection and VPN.';
    case '3D000':
      return local
        ? `The database "${target.database}" does not exist. Create it yourself with: createdb ${target.database}. The project never creates or overwrites a database automatically.`
        : 'The database named in DATABASE_URL does not exist on that server. Check the name. The project never ' +
            'creates or overwrites a database automatically.';
    case '28P01':
    case '28000':
      return local
        ? `PostgreSQL rejected the login for ${where}. Check the user name and password in DATABASE_URL (apps/backend/.env).`
        : 'PostgreSQL rejected the login. Check the user name and password in DATABASE_URL (apps/backend/.env).';
    default:
      return local
        ? `Could not connect to ${where}${code ? ` (error code ${code})` : ''}. Check that PostgreSQL is running and DATABASE_URL is correct.`
        : `Could not connect to the database${code ? ` (error code ${code})` : ''}. Check that the server is ` +
            'running and reachable and that DATABASE_URL is correct.';
  }
}
