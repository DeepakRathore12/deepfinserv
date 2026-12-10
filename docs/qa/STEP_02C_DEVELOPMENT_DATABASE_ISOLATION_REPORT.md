# DeepFinserv — Step 2C: Development Database Isolation and Staging Protection

Date: 2026-12-03. Scope: local development database and protection of staging. Nothing was deployed, no AWS resource was
touched, no staging or production data was read or changed, and nothing is committed.

## Status

**Step 2C is implemented and verified on a disposable local PostgreSQL.** Ordinary `pnpm dev` can no longer reach the staging
database. The first live proof was unplanned and useful: your already-running `pnpm dev` backend exited with
`Failed ... Exit status 1` as soon as the new guard loaded, because the untracked `apps/backend/.env` still points at the
remote staging database. **You must change that one line by hand (section 10) before `pnpm dev` starts again.**

## 1. Original configuration problem

- `apps/backend/.env` had `NODE_ENV=development` and a `DATABASE_URL` pointing at the remote staging database.
- `pnpm dev` (`tsx watch src/server.ts`), `migrate`, `seed` and `staff:create` all load that file, so ordinary development wrote to staging. That is how
  the Step 2A incident happened.
- Step 2B protected E2E and unit tests only. Nothing stopped plain development, a `migrate:rollback`, or a host override in the URL.
- `.env.example` suggested `dk_finance`, a name that is shared with the compose stack, and there was no `db:check`, no local-first guidance
  and no friendly error for a missing local database.

## 2. Files inspected

`apps/backend/.env.example`; `apps/backend/.env` (only to classify the host and confirm that it is not local, never edited, never printed; hash
verified unchanged); `apps/backend/package.json`; root `package.json`; `apps/backend/src/config/{env.ts,db.ts,db-guard.ts}`;
`apps/backend/src/{server.ts,app.ts}`; `apps/backend/src/database/{cli.ts,create-staff.ts,seeds/index.ts}`; `apps/backend/tests/{global-setup.ts,db-guard.test.ts}`;
`apps/backend/scripts/e2e-stack.ts`; `docker-compose.yml`; `docker-compose.prod.yml`; `.github/workflows/ci.yml`; `ecosystem.config.cjs`;
`infra/docker/backend.Dockerfile`; `infra/scripts/deploy.sh`; `.gitignore`; `.dockerignore`; `README.md`; `docs/database.md`; `docs/deployment.md`;
`docs/deployment-docker.md`; root `.env.example`.

## 3. Files changed

| File                                                  | Change                                                                                                                                    |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/backend/src/config/db-guard.ts`                 | Central guard: local-only rule for workstation runs, destructive-operation rule, opt-in rule, secret-free messages, connection-error text |
| `apps/backend/src/config/env.ts`                      | Runs the guards at startup, adds the local setup hint when `DATABASE_URL` is missing or malformed, prints the staging warning banner      |
| `apps/backend/src/server.ts`                          | On workstation runs, checks the database before listening and stops with a plain message; logs `host:port/name` only                      |
| `apps/backend/src/database/cli.ts`                    | `rollback` guarded before any connection; friendly connection errors                                                                      |
| `apps/backend/src/database/create-staff.ts`           | Friendly connection errors                                                                                                                |
| `apps/backend/src/database/check.ts` (new)            | `pnpm db:check`: read-only `select 1`, prints environment and `host:port/database`                                                        |
| `apps/backend/package.json`, root `package.json`      | Script changes (section 7)                                                                                                                |
| `apps/backend/.env.example`                           | Local default `postgres://localhost:5432/deepfinserv_dev`, no password, notes on test and E2E databases and the opt-in                    |
| `apps/backend/tests/db-guard.test.ts`                 | Extended unit tests                                                                                                                       |
| `apps/backend/tests/dev-guard.cli.test.ts` (new)      | Starts the real entry points with fake or local URLs and checks the behaviour and the output                                              |
| `.github/workflows/ci.yml`                            | End-to-end step now calls `pnpm e2e` (Step 2B had broken it)                                                                              |
| `README.md`, `docs/database.md`, `docs/deployment.md` | "Local database" section, setup commands, manual `.env` instructions, opt-in procedure, rollback note                                     |

`apps/backend/.env` was **not** touched. `.gitignore` and `.dockerignore` already exclude `.env` and `.env.*` (except `.env.example`); verified, no change needed.

## 4. New local database configuration

| Purpose                | Database          | Connection (no password committed)          | Used by                                                   |
| ---------------------- | ----------------- | ------------------------------------------- | --------------------------------------------------------- |
| Everyday development   | `deepfinserv_dev` | `postgres://localhost:5432/deepfinserv_dev` | `pnpm dev`, `migrate`, `seed`, `staff:create`, `db:check` |
| Unit and API tests     | `dk_test`         | `TEST_DATABASE_URL`                         | `pnpm -r test`                                            |
| End-to-end tests       | `dk_e2e`          | `E2E_DATABASE_URL`                          | `pnpm e2e`                                                |
| Staging and production | not for local use | configured on the servers                   | deployed environments                                     |

- Credentials follow whatever your local PostgreSQL requires. If it needs a login, you write `USER:PASSWORD@` in your own untracked `.env`. No password is invented or committed.
- Nothing creates or overwrites a database for you, and a missing database never falls back to another one.
- Docker Compose is unchanged (its own `db` container, `dk_finance`). The guard applies to runs of the TypeScript source (`tsx`) and to `node dist/…` runs started with `--local-dev`, not to deployed processes.

## 5. Database safety protections

For a local run (`tsx` source runs, which includes `pnpm dev`, `migrate`, `seed`, `staff:create`, `db:check`, and `pnpm start` via `--local-dev`):

- Rejects any host that is not `localhost`, `127.0.0.1` or `::1`.
- Rejects database names with staging or production markers (`stag`, `staging`, `stg`, `uat`, `prod`, `production`, `prd`, `live`).
- Rejects multi-host connection strings.
- Rejects redirecting query parameters: `host`, `hostaddr`, `service`, `port`, `dbname`, `user`.
- Rejects protocols other than `postgres://` and `postgresql://`.
- Messages never include the password, the user, or the full URL. Only `host:port/database` is ever shown, and only for the database that is being refused or used.
- A local database that is down, missing, or rejects the login produces a plain message (`Cannot reach PostgreSQL at 127.0.0.1:1/deepfinserv_dev. Start your local PostgreSQL server, or check the host and port in DATABASE_URL.`) and stops.
- Test mode (`NODE_ENV=test`) and `OTP_ECHO=true` still require a local `*_test` or `*_e2e` database (Step 2B), and the opt-in below is ignored in test mode.

**Explicit staging opt-in** (not the default, not used by `pnpm dev`, never inherited by unit tests or E2E, never available for production). All three parts are required:

1. The command-line flag `--allow-remote-staging-db`, which only the `dev:remote-staging` script passes.
2. `DEV_REMOTE_DB_HOST` equal to the exact database host.
3. `DEV_REMOTE_DB_ACK=I_UNDERSTAND_THIS_WRITES_TO_STAGING`.

On top of that: `NODE_ENV` must be `development`, the host or database name must identify staging, and a name or host with a production marker is always refused. A warning banner
(`SHARED REMOTE STAGING DATABASE`) is printed at startup. The environment variables alone do nothing without the flag, so a stray exported variable cannot turn it on. There is no switch that disables the guards.

## 6. Destructive operation protections

- `migrate:rollback` (`cli.js rollback`) now refuses unless the database is on this machine and named `*_dev`, `*_test` or `*_e2e`. It is checked before any connection is opened, in every environment, and no override exists.
- Backend test `global-setup.ts` (the schema rollback) and the E2E runner (schema reset and cleanup truncation) keep their Step 2B check: local, `*_test` or `*_e2e` only.
- Test cleanup never runs against `deepfinserv_dev`; the dev name is allowed for rollback only.
- **Behaviour change to be aware of:** the deployment guide used to say a bad release's migration could be undone with `cli.js rollback` on the server. That command now refuses on a production or staging database. `docs/deployment.md` is updated: revert with a new forward migration or restore the pre-release backup.

## 7. Package scripts updated

| Script                                                   | Change                                                                                            |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `@dk/backend dev`                                        | Unchanged command; now guarded (local database only)                                              |
| `@dk/backend dev:remote-staging` (new)                   | Same watcher plus `--allow-remote-staging-db`; still needs the host and acknowledgement variables |
| `@dk/backend db:check`, root `db:check` (new)            | Read-only connectivity check                                                                      |
| `@dk/backend start`                                      | Adds `--local-dev` so a manual local start of the built server is guarded                         |
| `pnpm e2e`, `migrate*`, `seed`, `staff:create`, `*:prod` | Unchanged; `build` never runs migrations                                                          |

CI: the End-to-end step calls `pnpm e2e` with `E2E_DATABASE_URL` set to the CI service database `dk_test`.

## 8. Tests actually executed

All on a temporary PostgreSQL 18 at `127.0.0.1:55432` (databases `deepfinserv_dev`, `dk_test`, `dk_e2e`), created for this step and deleted afterwards. Any non-local URL used in a test is a fake host under `.invalid` with a fake password. No test used the real staging string, and no test connected to staging or production.

| #   | Requirement                           | How it was executed                                                                                                                                                                                                                              |
| --- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Normal development, local dev DB      | `pnpm … db:check`, `migrate`, `seed --samples`, `staff:create` against `deepfinserv_dev`; the real `dev` script on port 4140 reported `[api] database: 127.0.0.1:55432/deepfinserv_dev`, `API listening`, and health `ok`                        |
| 2   | Development, no DB configured         | Subprocess test (`check.ts`, no `DATABASE_URL`)                                                                                                                                                                                                  |
| 3   | Development, remote staging-style URL | Subprocess test and the real `dev` script with a fake `ss-stag-db.example.invalid / app_staging` URL                                                                                                                                             |
| 4   | Development, production-like URL      | Subprocess test (`prod-db.example.invalid / deepfinserv_production`), with and without the full opt-in                                                                                                                                           |
| 5   | Unit tests with the test DB           | `pnpm -r test` with `TEST_DATABASE_URL` on `dk_test`                                                                                                                                                                                             |
| 6   | E2E with the E2E DB                   | `pnpm e2e` with `E2E_DATABASE_URL` on `dk_e2e`                                                                                                                                                                                                   |
| 7   | Destructive migration guard           | Subprocess tests (remote host with full opt-in refused; local non-disposable name `dk_finance` refused); real `migrate:rollback` allowed on `deepfinserv_dev` and then `migrate` re-applied                                                      |
| 8   | Host override rejection               | Subprocess tests: `?host=` override and multi-host list                                                                                                                                                                                          |
| 9   | No secrets in errors                  | Every subprocess call asserts that the fake password and any URL with credentials are absent from stdout and stderr; unit tests assert it for each refusal path                                                                                  |
| 10  | Explicit opt-in                       | Unit matrix; subprocess tests: complete opt-in shows the banner, variables without the flag are refused, opt-in ignored in test mode, production host refused even with the full opt-in; real `dev:remote-staging` without the variables refused |

Also run: `pnpm exec prettier --check .`, `pnpm -r typecheck`, `pnpm --filter @dk/frontend lint`, `pnpm -r build`, and one run of `db:check` with the real `.env` (see 9).

## 9. Test results

| Check                                                                | Result                                                                                                                                 |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Backend tests                                                        | **105 passed** (5 files). Previously 66; 39 new (guard unit tests and 11 subprocess tests)                                             |
| Shared / frontend tests                                              | 15 passed / 9 passed                                                                                                                   |
| `pnpm e2e` (isolated)                                                | 12 passed, 2 skipped (credit-score submission, skipped by design); test data cleaned                                                   |
| Typecheck, lint, Prettier check                                      | Pass, pass, pass                                                                                                                       |
| `pnpm -r build`                                                      | Pass; no migrations ran                                                                                                                |
| Real dev script, local DB                                            | Started, `[api] database: 127.0.0.1:55432/deepfinserv_dev`, health `ok`                                                                |
| Real dev script, local DB down                                       | Stopped with the plain "Cannot reach PostgreSQL at 127.0.0.1:1/deepfinserv_dev" message                                                |
| Real dev script, remote URL / `dev:remote-staging` without variables | Refused before listening; no port opened                                                                                               |
| tsx / `tsx watch` detection                                          | Verified empirically; the guard applies under the watcher (this was an open assumption)                                                |
| Your actual `apps/backend/.env`                                      | `db:check` refused it (remote host), made no connection, and the file hash was unchanged. Your running dev backend exited the same way |
| Postgres test with the real staging host                             | **NOT TESTED**, by design                                                                                                              |
| CI E2E step in GitHub Actions                                        | **NOT TESTED** (workflow edited, cannot run here)                                                                                      |

The frontend build printed `ECONNREFUSED 127.0.0.1:4000` for some pages because no API was running then (this was the staging-backed dev server you had stopped). The build still completed and read nothing from any database.

## 10. Remaining owner actions

1. **Edit `apps/backend/.env` by hand.** Make sure no `pnpm dev` is running, then change the single line
   `DATABASE_URL=…` (the remote staging URL) to `DATABASE_URL=postgres://localhost:5432/deepfinserv_dev`. Add `USER:PASSWORD@` before `localhost` only if your local PostgreSQL requires a login. Keep the staging URL in your password manager, not in this file.
2. Create the databases once: `createdb deepfinserv_dev`, `createdb dk_test`, `createdb dk_e2e`.
3. Run `pnpm db:check`, then `pnpm --filter @dk/backend migrate`, `seed --samples`, `staff:create`, then `pnpm dev`.
4. Decide on the staging incident cleanup separately. It is still **not** authorised and nothing was done to those records.
5. Approve the CI workflow change after the first green GitHub run, and decide whether a production rollback needs a documented, supervised procedure now that `cli.js rollback` refuses there.

## 11. Confirmation that staging was not modified

- No connection to staging or production was made in this step. Every database used was the temporary local server or a fake `.invalid` host that cannot resolve.
- The one run against your real `.env` stopped in the guard before a connection was opened.
- The four test callbacks, four consent rows, six OTP rows and the older November records were not read, updated, closed, reassigned or deleted. No cleanup SQL, truncation, E2E run or migration was run against staging.
- `apps/backend/.env` was not edited (hash unchanged). No credentials or full URLs appear in this report or in any output I produced.
- The temporary PostgreSQL server and its data directory were stopped and deleted. Your running frontend dev server on port 3000 was left alone.

## 12. Remaining risks

- **A deliberately bypassed guard:** someone can still run a built server by hand with the staging URL (`node dist/server.js` without `--local-dev`), which is how the deployed processes must work. The guard cannot distinguish that from a server, so `.env` hygiene (section 10) is the real fix, and `pnpm start` now carries `--local-dev`.
- The staging opt-in exists and, when deliberately enabled, writes to the shared database. It was verified only with fake hosts.
- The marker-based classifier recognises common staging and production words. A staging database with an unusual name would be refused by the local-only rule for ordinary development, but cannot be allowlisted for the opt-in unless its host or name contains a staging marker.
- `cli.js rollback` on servers now refuses; a documented alternative for emergency schema reverts is still needed.
- The CI E2E change is untested in GitHub. CI uses `dk_test` for both unit tests and E2E, and each resets that database, so they must stay sequential.
- Frontend builds and `next dev` still call the API at port 4000 by default. If the old staging-backed server is not running they fail softly; they read, they do not write.
- Workstation uses Node v20.20.0 while the project requires Node 22 or newer. A Vitest reporter crash (`Map.groupBy`) can hide failure details on Node 20 only when a test fails.
- All of this work is uncommitted, including the earlier steps.
