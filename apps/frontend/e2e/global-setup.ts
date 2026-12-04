/**
 * Fail-fast guard. The E2E suite creates fake customers, leads and callback requests, so it must only run
 * against the dedicated test stack started by `pnpm e2e`. Anything unexpected stops the run before a browser opens.
 */

/** Ports used by development servers. The test stack never uses them. */
const DEV_PORTS = new Set(['3000', '4000', '80', '443', '']);
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);

function stop(reason: string): never {
  throw new Error(
    `E2E safety check failed: ${reason}\n` +
      'Run the suite with `pnpm e2e` from the repository root. It starts a dedicated API and frontend against a ' +
      'disposable local database. Nothing was sent to any server.',
  );
}

export default async function globalSetup() {
  if (!process.env.E2E_RUN_ID || process.env.E2E_EXPECT_API_MODE !== 'test') {
    stop('this run was not started by the E2E stack runner (E2E_RUN_ID is missing).');
  }
  const base = process.env.E2E_BASE_URL;
  if (!base) stop('E2E_BASE_URL is not set.');

  let url: URL;
  try {
    url = new URL(base);
  } catch {
    stop('E2E_BASE_URL is not a valid URL.');
  }
  if (url.protocol !== 'http:') stop('E2E_BASE_URL must be plain http on this machine.');
  if (!LOOPBACK.has(url.hostname)) stop(`E2E_BASE_URL host "${url.hostname}" is not this machine.`);
  if (DEV_PORTS.has(url.port)) stop(`port ${url.port || '(default)'} is reserved for development servers.`);

  // The API behind the frontend must say it is in test mode, which the backend only does when its database is
  // a local *_test / *_e2e database (see apps/backend/src/config/db-guard.ts).
  let mode: unknown;
  try {
    const res = await fetch(new URL('/api/v1/health', url), { signal: AbortSignal.timeout(10_000) });
    mode = ((await res.json()) as { mode?: unknown }).mode;
  } catch {
    stop('the API behind E2E_BASE_URL did not answer /api/v1/health.');
  }
  if (mode !== 'test') stop('the API behind E2E_BASE_URL is not running in test mode.');
}
