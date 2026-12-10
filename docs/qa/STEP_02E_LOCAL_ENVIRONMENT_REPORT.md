# DeepFinserv — Step 2E: Local Environment Verification

Date: 2026-12-03. Scope: verify the owner's local development environment after Step 2D.
Nothing was committed, pushed or deployed. No database record was changed, no cleanup SQL ran, and no staging or production system was contacted.

## Result

**The local environment is not ready yet: 3 of the 5 environment checks fail.** The safety checks pass. The failures are all owner actions that I was not asked to perform, and none of them were done for you.

| #   | Task                                                     | Result                                                                                 |
| --- | -------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| 1   | Node.js 22 or newer                                      | **FAIL**: v20.20.0                                                                     |
| 2   | pnpm version                                             | **PASS**: 10.28.0 (matches `packageManager`)                                           |
| 3   | `apps/backend/.env` uses the local development database  | **FAIL**: it still points at a remote database                                         |
| 4   | `pnpm db:check`                                          | **FAIL (by design)**: the guard refuses the configured remote database                 |
| 5   | `deepfinserv_dev`, `dk_test`, `dk_e2e` reachable locally | **FAIL**: the local PostgreSQL service is stopped, so none of the three can be reached |
| 6   | Guard refuses remote database URLs                       | **PASS** (6 of 6 cases refused)                                                        |
| 7   | No staging or production connection attempted            | **PASS**                                                                               |
| 8   | No credentials or password URLs printed                  | **PASS** (see section 7 for one wrinkle in the tooling output)                         |

## 1. Versions

| Item                          | Value                                                                                                        |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Node.js                       | **v20.20.0** (`C:\Program Files\nodejs\node.exe`, the only Node on `PATH`). Project `engines.node` is `>=22` |
| pnpm                          | 10.28.0                                                                                                      |
| Local PostgreSQL installation | PostgreSQL 18 installed (`postgresql-x64-18`), service status **Stopped**                                    |
| Listening ports               | 3000 (the frontend dev server). Nothing on 4000 and nothing on 5432                                          |

pnpm prints `WARN Unsupported engine: wanted {"node":">=22"} (current v20.20.0)` on every command. Step 2D used a temporary Node 22, so its results are not evidence that this machine can run the project. Nothing was installed or changed on this machine in this step either.

## 2. `apps/backend/.env`

Checked by parsing the `DATABASE_URL` line and printing only the classification, never the value:

| Property               | Value                                                   |
| ---------------------- | ------------------------------------------------------- |
| Scheme                 | `postgres`                                              |
| Host                   | **Not local** (hidden here on purpose)                  |
| Port                   | 5432                                                    |
| Database name          | **`[REDACTED_STAGING_DB_NAME]`**, not `deepfinserv_dev` |
| Contains login details | Yes (user and password, not printed)                    |
| File last modified     | 2026-11-13 17:03 (not touched by any step)              |

So the file still has the remote staging configuration. The Step 2C manual edit has not been made yet. I did not edit the file.

## 3. `pnpm db:check` with the configured `.env`

- Exit code 1. The guard stopped it at "refusing to use remote database host" before any database module was loaded.
- The output never reached the `Connection :` step and contained no network errors (`ECONNREFUSED`, `ETIMEDOUT`, `ENOTFOUND`). The host was not printed.
- This is the expected, safe behaviour, and it is also why the check is a failure: the owner's configured database is not a local development database.

## 4. Local databases

The owner's local server is not running, so I could not verify these three databases on it.

| Database          | Check on the owner's server (`localhost:5432`, no password, the `.env.example` default) | Result                                                                                                                                  |
| ----------------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `deepfinserv_dev` | `pnpm db:check` with an explicit `DATABASE_URL`                                         | **FAIL**: connection refused. Message: "Cannot reach PostgreSQL at localhost:5432/deepfinserv_dev. Start your local PostgreSQL server…" |
| `dk_test`         | same                                                                                    | **FAIL**: connection refused                                                                                                            |
| `dk_e2e`          | same                                                                                    | **FAIL**: connection refused                                                                                                            |

I did not start the Windows service, because that changes the owner's machine (and needs administrator rights). I also do not know which login your installation requires, so I could not tell whether the three databases already exist.

**Tooling rehearsal, not your environment:** to confirm that the commands themselves work, I created a throwaway PostgreSQL 18 cluster on `127.0.0.1:55432` with the three database names and ran `pnpm db:check` against each one. All three returned `Connection: OK (read-only check)`. That cluster has been stopped and deleted. It says nothing about the databases on your server.

## 5. Safety checks

**Guard refusal of remote and unsafe URLs.** The real `db:check` entry point was started with fake `.invalid` hosts and a fake password. No DNS lookup or connection is possible for those hosts, and each run stopped before the `Connection` step:

| Case                              | Exit | Refused before connecting | Password in the output |
| --------------------------------- | ---- | ------------------------- | ---------------------- |
| Remote staging-style URL          | 1    | Yes                       | No                     |
| Production-like URL               | 1    | Yes                       | No                     |
| Remote host, plain database name  | 1    | Yes                       | No                     |
| Multi-host connection string      | 1    | Yes                       | No                     |
| `?host=` override on a local host | 1    | Yes                       | No                     |
| No `DATABASE_URL` configured      | 1    | Yes (setup instructions)  | No                     |

**Guard test suites** (against the throwaway cluster, Node 20): `tests/db-guard.test.ts` and `tests/dev-guard.cli.test.ts`, **63 of 63 passed**. These cover the remote and production URL rules, the three-part staging opt-in, the destructive-operation rule and the secret-free messages.

## 6. No staging or production connection

- The only run that used the real `.env` (section 3) stopped in the guard. I counted TCP connections to any non-local address on port 5432 before and after that run: **0 and 0**.
- Every other URL was either a fake `.invalid` host, `localhost:5432` (refused, nothing listening) or `127.0.0.1:55432` (the throwaway cluster).
- No database record was read from or written to the owner's server, and the incident records were not touched. `STEP_02B_STAGING_DATA_INCIDENT_REPORT.md` is unmodified (last changed 12:00, before this step).

## 7. Failures and observations

1. **Node 20 instead of 22.** The pnpm engine warning appears on every command, and Vitest's reporter has a known crash on Node 20 when a test fails.
2. **`.env` still has the staging URL and the database name `[REDACTED_STAGING_DB_NAME]`.** Every development command refuses to run until it is changed.
3. **Local PostgreSQL is stopped.** I could not tell whether `deepfinserv_dev`, `dk_test` and `dk_e2e` exist yet.
4. **Tooling wrinkle (minor).** When a local server is unreachable, `db:check` first prints a raw `Acquire connection error: AggregateError [ECONNREFUSED]` line from the database library and then the friendly "Cannot reach PostgreSQL…" message. It contains no credentials, but the first line is noisy. It can be tidied in a later step.
5. **Port 3000** is still occupied by the dev server you started earlier. It was not touched.

## 8. Next steps for the owner

1. Install Node 22 or newer (nvm-windows, fnm or the Node installer) and confirm `node -v`.
2. Start the local PostgreSQL service (`postgresql-x64-18`) from Services, or `net start postgresql-x64-18` in an administrator terminal.
3. Create the databases if they are missing: `createdb deepfinserv_dev`, `createdb dk_test`, `createdb dk_e2e`. Add `-U <your user>` if your installation needs it.
4. Stop any running `pnpm dev`, then edit `apps/backend/.env` by hand: set `DATABASE_URL=postgres://localhost:5432/deepfinserv_dev`, and add `USER:PASSWORD@` before `localhost` only if your local PostgreSQL requires a login. Keep the old staging URL in a password manager, not in this file.
5. Run `pnpm db:check`, then `pnpm --filter @dk/backend migrate`, `seed --samples`, `staff:create`, then `pnpm dev`.
6. Re-run this step's checks. Ask me to do that, and I will repeat tasks 1 to 5 against your real server.
7. Still pending from earlier steps: the staging incident cleanup decision, handling of the Step 2B report before any commit, and the commit grouping in the Step 2D report.

## 9. Restrictions followed

No staging or production access, no database record changed or deleted, no cleanup SQL, no edit of the incident report or of `.env`, no commit, push or deploy, nothing staged, no user change discarded. The throwaway PostgreSQL cluster was removed and no environment variables were left set.
