/**
 * Runs the Playwright E2E suite against a dedicated, disposable test stack.
 *
 *   pnpm e2e                      run the whole suite
 *   pnpm e2e -- --project=desktop pass extra arguments to Playwright
 *   pnpm e2e -- --check           run only the safety checks, start nothing
 *
 * Isolation rules, all enforced here:
 *  - The database comes only from E2E_DATABASE_URL (default: a local dk_e2e database). It must be on this machine and
 *    named *_test or *_e2e, otherwise the run stops before any connection is made. No .env file is read.
 *  - The API and frontend are started by this script on their own ports (4100 / 3100). If a port is already in use
 *    the run stops: an existing server is never reused.
 *  - Child processes receive an explicit allow-list of variables. DATABASE_URL, TEST_DATABASE_URL, API_INTERNAL_URL
 *    and NEXT_PUBLIC_* from the caller's shell are not passed on. Secrets are random for each run.
 *  - The API itself refuses test mode against a non-local database (src/config/db-guard.ts), and Playwright's
 *    global setup refuses to run unless the API reports test mode (apps/frontend/e2e/global-setup.ts).
 *  - Cleanup only ever touches the validated E2E database.
 *
 * Connection strings, passwords and keys are never printed.
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import knex, { type Knex } from 'knex';
import { assertLocalTestDatabase, type DatabaseTarget, UnsafeDatabaseError } from '../src/config/db-guard';
import { migrationSource } from '../src/database/migrations';
import { seedProducts, seedSamples } from '../src/database/seeds';

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const frontendDir = path.resolve(backendDir, '../frontend');

const DEFAULT_DATABASE_URL = 'postgres://dk:dk@localhost:5432/dk_e2e';
const API_PORT = Number(process.env.E2E_API_PORT ?? 4100);
const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 3100);
const RESERVED_PORTS = new Set([80, 443, 3000, 4000, 5432]);
const DIST_DIR = '.next-e2e';

/** Tables that public traffic writes to. Reference data (products, lenders, rate cards) is kept. */
const DATA_TABLES = [
  'otp_challenges',
  'consents',
  'customers',
  'callbacks',
  'partner_applications',
  'grievances',
  'credit_score_requests',
  'audit_log',
  'staff_sessions',
];

/** The only variables copied from the caller's shell into child processes. */
const PASS_THROUGH = [
  'PATH',
  'Path',
  'PATHEXT',
  'SystemRoot',
  'SYSTEMROOT',
  'windir',
  'COMSPEC',
  'TEMP',
  'TMP',
  'HOME',
  'HOMEDRIVE',
  'HOMEPATH',
  'USERNAME',
  'USERPROFILE',
  'APPDATA',
  'LOCALAPPDATA',
  'ProgramData',
  'ProgramFiles',
  'ProgramFiles(x86)',
  'NUMBER_OF_PROCESSORS',
  'PROCESSOR_ARCHITECTURE',
  'OS',
  'LANG',
  'E2E_BROWSER_CHANNEL',
];

const log = (msg: string) => console.log(`[e2e] ${msg}`);

/** A deliberate stop. Thrown, not exited, so the cleanup in `finally` always runs. */
class Stop extends Error {}

function fail(msg: string): never {
  throw new Stop(msg);
}

function baseEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const k of PASS_THROUGH) if (process.env[k] !== undefined) env[k] = process.env[k];
  return env;
}

function isPortInUse(port: number): Promise<boolean> {
  const probe = (host: string) =>
    new Promise<boolean>((resolve) => {
      const s = net.connect({ port, host });
      s.setTimeout(1500);
      s.once('connect', () => (s.destroy(), resolve(true)));
      s.once('timeout', () => (s.destroy(), resolve(false)));
      s.once('error', () => resolve(false));
    });
  return Promise.all([probe('127.0.0.1'), probe('::1')]).then(([a, b]) => a || b);
}

async function waitFor(what: string, check: () => Promise<boolean>, child?: ChildProcess, ms = 120_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (child && child.exitCode !== null) fail(`${what} exited early (code ${child.exitCode}).`);
    if (await check().catch(() => false)) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  fail(`${what} did not become ready in ${ms / 1000}s.`);
}

async function health(base: string): Promise<{ status?: string; mode?: string }> {
  const res = await fetch(`${base}/api/v1/health`, { signal: AbortSignal.timeout(5000) });
  return (await res.json()) as { status?: string; mode?: string };
}

/** Delete test rows from the validated E2E database. Re-validates the URL itself so it cannot be misused. */
async function cleanupE2eData(url: string): Promise<void> {
  assertLocalTestDatabase(url, 'E2E cleanup');
  const k = knex({ client: 'pg', connection: url });
  try {
    const present = await k('information_schema.tables')
      .where({ table_schema: 'public' })
      .whereIn('table_name', DATA_TABLES)
      .pluck('table_name');
    if (present.length > 0) {
      await k.raw(
        `TRUNCATE TABLE ${present.map((t: string) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`,
      );
    }
  } finally {
    await k.destroy();
  }
}

async function resetSchema(url: string): Promise<void> {
  assertLocalTestDatabase(url, 'E2E database reset');
  const k: Knex = knex({ client: 'pg', connection: url, migrations: { migrationSource } });
  try {
    await k.migrate.rollback(undefined, true);
    await k.migrate.latest();
    await seedProducts(k);
    await seedSamples(k);
  } finally {
    await k.destroy();
  }
}

const children: ChildProcess[] = [];

function killTree(child: ChildProcess) {
  if (child.pid === undefined || child.exitCode !== null) return;
  if (process.platform === 'win32')
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else child.kill('SIGTERM');
}

function start(name: string, args: string[], cwd: string, env: NodeJS.ProcessEnv): ChildProcess {
  const child = spawn(process.execPath, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const tag = (d: Buffer) =>
    d
      .toString()
      .split(/\r?\n/)
      .filter(Boolean)
      .forEach((l) => console.log(`[${name}] ${l.slice(0, 300)}`));
  child.stdout?.on('data', tag);
  child.stderr?.on('data', tag);
  children.push(child);
  return child;
}

async function runToCompletion(name: string, args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  const child = start(name, args, cwd, env);
  return new Promise<number>((resolve) => child.once('exit', (code) => resolve(code ?? 1)));
}

async function main() {
  const argv = process.argv.slice(2).filter((a) => a !== '--');
  const checkOnly = argv.includes('--check');
  const playwrightArgs = argv.filter((a) => a !== '--check');

  // 1. Validate the database before anything connects to it.
  const databaseUrl = process.env.E2E_DATABASE_URL ?? DEFAULT_DATABASE_URL;
  let target: DatabaseTarget;
  try {
    target = assertLocalTestDatabase(databaseUrl, 'E2E');
  } catch (e) {
    if (e instanceof UnsafeDatabaseError) fail(e.message);
    throw e;
  }
  log(`database: ${target.host}:${target.port}/${target.database} (local, disposable)`);

  // 2. Dedicated ports, never an existing server.
  for (const [label, port] of [
    ['API', API_PORT],
    ['frontend', WEB_PORT],
  ] as const) {
    if (!Number.isInteger(port) || port < 1024 || port > 65535 || RESERVED_PORTS.has(port)) {
      fail(
        `${label} port ${port} is not allowed. Use a free port from 1024 up that is not used by development.`,
      );
    }
    if (await isPortInUse(port)) {
      fail(`${label} port ${port} is already in use. The E2E stack never reuses an existing server.`);
    }
  }
  if (API_PORT === WEB_PORT) fail('The API and frontend ports must differ.');
  log(`ports: API ${API_PORT}, frontend ${WEB_PORT} (free)`);

  if (checkOnly) {
    log('--check: all safety checks passed. Nothing was started.');
    return 0;
  }

  const runId = randomUUID();
  const apiBase = `http://127.0.0.1:${API_PORT}`;
  const webBase = `http://127.0.0.1:${WEB_PORT}`;
  const nextBin = path.join(frontendDir, 'node_modules/next/dist/bin/next');
  const playwrightCli = path.join(frontendDir, 'node_modules/@playwright/test/cli.js');
  for (const f of [nextBin, playwrightCli]) if (!existsSync(f)) fail(`missing ${f}. Run pnpm install.`);

  // Next.js rewrites these generated/tracked files when the dist directory is not .next. Restore them afterwards.
  const touched = ['next-env.d.ts', 'tsconfig.json'].map((f) => path.join(frontendDir, f));
  const snapshots = new Map(touched.map((f) => [f, readFileSync(f)]));
  const restore = () => {
    for (const [f, content] of snapshots) writeFileSync(f, content);
  };

  let exitCode = 1;
  try {
    // 3. Fresh schema in the disposable database.
    log('resetting the E2E database schema');
    await resetSchema(databaseUrl);

    // 4. API in test mode, with random secrets and an explicit environment.
    const key = () => randomBytes(32).toString('base64');
    const apiEnv: NodeJS.ProcessEnv = {
      ...baseEnv(),
      NODE_ENV: 'test',
      PORT: String(API_PORT),
      DATABASE_URL: databaseUrl,
      DATABASE_SSL: 'false',
      CORS_ORIGINS: `${webBase},http://localhost:${WEB_PORT}`,
      DATA_ENCRYPTION_KEY: key(),
      HASH_PEPPER: key(),
      TOKEN_SECRET: key(),
      OTP_PROVIDER: 'console',
      OTP_ECHO: 'true',
      BUREAU_PROVIDER: 'none',
      COOKIE_SECURE: 'false',
      LOG_LEVEL: 'warn',
    };
    log('starting the test API');
    const api = start('api', ['--import', 'tsx', 'src/server.ts'], backendDir, apiEnv);
    await waitFor('test API', async () => (await health(apiBase)).mode === 'test', api, 60_000);
    log('test API is up and reports mode=test');

    // 5. Frontend built and started with its own dist directory so it cannot disturb a running dev server.
    const webEnv: NodeJS.ProcessEnv = {
      ...baseEnv(),
      NEXT_DIST_DIR: DIST_DIR,
      API_INTERNAL_URL: `${apiBase}/api/v1`,
      NEXT_PUBLIC_SITE_URL: webBase,
      NEXT_PUBLIC_ALLOW_INDEXING: 'false',
      NEXT_TELEMETRY_DISABLED: '1',
    };
    log('building the frontend (this takes a minute)');
    const build = await runToCompletion('web-build', [nextBin, 'build'], frontendDir, webEnv);
    if (build !== 0) fail(`frontend build failed (exit ${build}).`);
    log('starting the test frontend');
    const web = start(
      'web',
      [nextBin, 'start', '-H', '127.0.0.1', '-p', String(WEB_PORT)],
      frontendDir,
      webEnv,
    );
    await waitFor('test frontend', async () => (await fetch(webBase)).ok, web, 60_000);

    // 6. The frontend must reach the test API, not anything else.
    const viaWeb = await health(webBase);
    if (viaWeb.mode !== 'test')
      fail('the frontend is not proxying to the test API. Aborting before any test runs.');
    log('frontend reaches the test API (mode=test)');

    // 7. Playwright, with an explicit environment.
    exitCode = await runToCompletion('playwright', [playwrightCli, 'test', ...playwrightArgs], frontendDir, {
      ...baseEnv(),
      E2E_RUN_ID: runId,
      E2E_BASE_URL: webBase,
      E2E_EXPECT_API_MODE: 'test',
    });
  } finally {
    for (const c of children) killTree(c);
    restore();
    try {
      await cleanupE2eData(databaseUrl);
      log('cleaned test data from the E2E database');
    } catch (e) {
      console.error(`[e2e] cleanup skipped: ${(e as Error).message.split('\n')[0]}`);
    }
  }
  return exitCode;
}

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    for (const c of children) killTree(c);
    process.exit(130);
  });
}

main()
  .then((code) => process.exit(code))
  .catch((e) => {
    for (const c of children) killTree(c);
    if (e instanceof Stop) {
      console.error(`[e2e] STOPPED: ${e.message}`);
      process.exit(2);
    }
    console.error(
      `[e2e] failed: ${String((e as Error).message).replace(/postgres(ql)?:\/\/\S+/gi, '[redacted]')}`,
    );
    process.exit(1);
  });
