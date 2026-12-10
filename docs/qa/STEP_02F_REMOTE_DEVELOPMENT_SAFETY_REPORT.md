# DeepFinserv - Step 2F: Remote Development Safety Hardening

Date: 3 December 2026. Status: implemented and verified offline. Nothing was committed, pushed, staged or deployed.

## 1. Summary

The owner has decided to develop against the existing shared remote staging database configured in
`apps/backend/.env`. This step adds safety around that decision without changing the database, its credentials or
its data.

| Objective                                              | Result                                                                                                                                              |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Preserve `DATABASE_URL` and credentials                | Done. `apps/backend/.env` SHA-256 is identical before and after this step.                                                                          |
| Preserve existing records                              | Done. No connection to staging was made. No SQL was run against it.                                                                                 |
| Keep the three-part remote staging opt-in              | Done. Unchanged and still tested.                                                                                                                   |
| Block accidental production scripts from a workstation | Done. `migrate:prod`, `seed:prod`, `staff:create:prod` now go through the guard.                                                                    |
| Read-only development mode                             | Added (`--readonly-db`, `dev:remote-staging:readonly`). It is a soft control, see section 4.                                                        |
| PGOPTIONS support in the client                        | Verified: the `pg` driver sends `options` / `PGOPTIONS` in the startup packet. Verified against a fake server and a throwaway local PostgreSQL.     |
| `DATABASE_SSL=false` review                            | Documented (section 5). Not changed. The startup banner now states the TLS state.                                                                   |
| Encryption and hashing keys untouched                  | Done. The key schema lines in `env.ts` and `utils/crypto.ts` are unchanged. No diff matches `DATA_ENCRYPTION_KEY`, `HASH_PEPPER` or `TOKEN_SECRET`. |

## 2. Implementation

### 2.1 Production scripts on a workstation

Before this step `pnpm migrate:prod`, `seed:prod` and `staff:create:prod` ran `node dist/...` directly. The guard
treats a run as a workstation run only when it sees `--local-dev` or a `.ts` entry file, so these scripts bypassed it
and would have written to whatever `DATABASE_URL` pointed at (the remote staging database).

Changes:

- `apps/backend/package.json`: the three `*:prod` scripts now append `--local-dev`.
- `apps/backend/src/config/db-guard.ts`: `isWorkstationRun(argv, procEnv)` also returns true when
  `npm_lifecycle_event` ends with `:prod`. This covers `pnpm run migrate:prod` even if the flag is dropped.
- Result: a workstation `*:prod` script refuses any remote database unless the full staging opt-in is present, and
  never runs against production.
- Deployments are unaffected. `deploy.sh`, PM2 and Docker run `node dist/...` directly, and the docs use the same
  form. No `*:prod` script is referenced by docs, CI or deploy scripts.

### 2.2 Extra approval for writes on the shared database

`assertWriteCommandAllowed` in `db-guard.ts` is called by `database/cli.ts` (`migrate`, `seed`) and
`database/create-staff.ts` (`staff:create`) before any connection or password prompt.

- A write command refuses to run in a read-only session.
- A write command against a remote database also needs `DEV_REMOTE_DB_WRITE_ACK` set to a separate approval phrase
  (documented in the guard source and held by the owner; it is intentionally not repeated in this report).
- `migrate status`, `migrate rollback` (already local-only) and unknown commands are unchanged.

This means the ordinary opt-in used for `dev:remote-staging` can no longer be reused to migrate or seed staging by
accident.

### 2.3 Read-only mode

- New flag `--readonly-db`, or `DEV_DB_READONLY=1` in the shell.
- New script `pnpm --filter @dk/backend dev:remote-staging:readonly`.
- `apps/backend/src/config/db.ts` exports `buildConnection`. When read-only is requested it adds
  `options: '-c default_transaction_read_only=on'` to the connection object, appended to any existing `PGOPTIONS`.
- `server.ts` logs `(read-only sessions)` next to the database target. The remote staging banner shows
  `Mode: READ-ONLY` or `Mode: READ-WRITE`.
- The guard rules are not weakened. Read-only mode does not make a remote host acceptable on its own.

### 2.4 Banner

The remote staging banner (`remoteStagingBanner`) now also prints the TLS state:
`TLS: OFF (DATABASE_SSL is not "true"). This connection is not encrypted.` or `TLS: ON`. It never prints the user,
password, URL or any approval phrase.

### 2.5 Files changed in this step

| File                                           | Change                                                                                |
| ---------------------------------------------- | ------------------------------------------------------------------------------------- |
| `apps/backend/src/config/db-guard.ts`          | `*:prod` detection, read-only helpers, write-command guard, banner mode and TLS lines |
| `apps/backend/src/config/db.ts`                | `buildConnection` with optional `options`                                             |
| `apps/backend/src/config/env.ts`               | Banner called with read-only and TLS state (key schema untouched)                     |
| `apps/backend/src/server.ts`                   | Passes env to `isWorkstationRun`, logs read-only state                                |
| `apps/backend/src/database/cli.ts`             | Strips guard flags, calls `assertWriteCommandAllowed`                                 |
| `apps/backend/src/database/create-staff.ts`    | Calls `assertWriteCommandAllowed`, strips guard flags                                 |
| `apps/backend/package.json`                    | `*:prod` scripts add `--local-dev`; new `dev:remote-staging:readonly`                 |
| `apps/backend/tests/remote-dev-safety.test.ts` | New. Offline tests with mocked configurations                                         |
| `apps/backend/tests/readonly-options.test.ts`  | New. Fake-server and throwaway-database tests of the startup options                  |
| `apps/backend/tests/dev-guard.cli.test.ts`     | Extended with write-command and read-only CLI cases                                   |
| `README.md`, `apps/backend/.env.example`       | Document read-only mode, write approval, `*:prod` behaviour, TLS banner               |

Not touched: `apps/backend/.env`, any credential, `utils/crypto.ts`, key schema lines, the staging incident report.

## 3. Verification

All tests used mocked configurations or a throwaway PostgreSQL 18 on `127.0.0.1:55432` created for this step and
since stopped and deleted. Staging was never contacted.

### 3.1 PGOPTIONS verification

| Check                                                                                              | Result                                                    |
| -------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `pg` source: `options` from config, else `PGOPTIONS`, sent in the startup message                  | Confirmed by reading the installed driver                 |
| Fake loopback TCP server captures the startup packet: `options` present when configured            | PASS                                                      |
| Startup packet has no `options` when not configured                                                | PASS                                                      |
| `PGOPTIONS` environment variable is honoured as a fallback; an explicit option wins                | PASS                                                      |
| Throwaway server: `show default_transaction_read_only` is `on` and `transaction_read_only` is `on` | PASS                                                      |
| Throwaway server: `create table` in a read-only session fails with SQLSTATE `25006`                | PASS                                                      |
| Throwaway server: ordinary session stays writable (`off`)                                          | PASS                                                      |
| Real API run on the throwaway database: reads return 200 in both modes                             | PASS                                                      |
| Real API run: `POST /callbacks` returns 201 read-write and 500 read-only, with no extra row        | PASS (the 500 is the generic error response, see risk R3) |
| Whether the staging server or an intermediary (RDS Proxy, PgBouncer) accepts startup options       | NOT TESTED. Needs a connection to staging.                |

### 3.2 Real `*:prod` entry points

After `pnpm --filter @dk/backend build`, the real package scripts were run with fake `.invalid` hosts and a fake
password. The password never appeared in any output. No connection was attempted for any refused case.

| Case                                                                     | Result                                                             |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| `migrate:prod`, remote host, development mode                            | Refused: opt-in missing                                            |
| `seed:prod`, remote host, development mode                               | Refused: opt-in missing                                            |
| `staff:create:prod`, remote host, development mode                       | Refused: opt-in missing                                            |
| `migrate:prod`, remote host, production mode                             | Refused: not allowed outside development                           |
| `migrate:prod --allow-remote-staging-db`, full opt-in, no write approval | Refused: needs `DEV_REMOTE_DB_WRITE_ACK`                           |
| `seed:prod --allow-remote-staging-db --readonly-db`, full opt-in         | Banner shown (READ-ONLY, TLS OFF), then refused: read-only session |
| `migrate:prod`, local throwaway database                                 | Ran                                                                |

One earlier harness run reported the sixth case as "opt-in missing" because my test script passed the two flags as a
single argument. A direct re-run with separate flags gave the result shown above. This was a test-script artefact,
not a product defect.

A deployed-style server run (`node dist/database/cli.js ...` without `--local-dev`) is unchanged. This is covered by
the offline tests, not by running it against any remote host.

### 3.3 Existing guard still rejects unsafe connections

`db-guard.test.ts`, `dev-guard.cli.test.ts` and `remote-dev-safety.test.ts` all pass. They cover remote hosts,
production-looking hosts and names, multi-host URLs, URL overrides, missing or partial opt-in, and test-mode
restrictions.

### 3.4 Regression

Run on Node v20.20.0 (the repository requires >=22, see risk R7). `TEST_DATABASE_URL` pointed at the throwaway
`dk_test`.

| Check                                                    | Result                                                                                                                                           |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pnpm exec prettier --check .`                           | PASS                                                                                                                                             |
| `pnpm -r typecheck`                                      | PASS                                                                                                                                             |
| `pnpm --filter @dk/frontend lint`                        | PASS                                                                                                                                             |
| `pnpm -r test`: shared                                   | PASS, 15 of 15                                                                                                                                   |
| `pnpm -r test`: frontend                                 | PASS, 9 of 9                                                                                                                                     |
| `pnpm -r test`: backend                                  | PASS, 146 of 146 in 7 files                                                                                                                      |
| `pnpm -r build`                                          | PASS. The frontend build logs `fetch failed` / `ECONNREFUSED 127.0.0.1:4000` because no API is running at build time; the build still completes. |
| `pnpm e2e` (own ports 4100 and 3100, throwaway `dk_e2e`) | PASS: 12 passed, 2 skipped, 0 failed. The two skips were not investigated in this step.                                                          |
| `apps/backend/.env` SHA-256 before and after             | Identical                                                                                                                                        |
| Key and crypto code                                      | No change                                                                                                                                        |

### 3.5 Cleanup

Throwaway PostgreSQL stopped and its data directory deleted. Temporary hash file deleted. No listeners remain on
ports 4150, 4151, 4100, 3100 or 55432. No `DEV_*`, `E2E_*`, `TEST_DATABASE_URL`, `DATABASE_URL` or `PGOPTIONS`
variables remain in the shell. `apps/frontend/next-env.d.ts` was restored after builds.

## 4. Remaining risks

| ID  | Risk                                                                                                                                                                                                                                         | Severity | Suggested follow-up                                                                                   |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------- |
| R1  | Read-only mode is a soft control. A session can run `SET default_transaction_read_only = off`, and the application does not, but it is not a database permission. A dedicated read-only PostgreSQL role is the real control.                 | High     | Owner creates a read-only database role for browsing. Not done here: it needs credential changes.     |
| R2  | Startup `options` may be rejected by RDS Proxy or PgBouncer. Not tested against staging.                                                                                                                                                     | Medium   | First authorised session: run the read-only connectivity check (section 6) and watch for the error.   |
| R3  | In read-only mode every write returns a generic HTTP 500 (PostgreSQL error `25006` is not mapped). Staff sign-in writes a session and lockout counters, so it fails too.                                                                     | Low      | Optional: map `25006` to a clear 503 in the error handler.                                            |
| R4  | A person who runs `node dist/database/cli.js ...` or `pnpm exec node dist/...` directly on a workstation still bypasses the guard, because that is the form used on servers.                                                                 | Medium   | Convention and review. A server-only allow flag would break current deploy scripts and was not added. |
| R5  | Unit tests, `pnpm test` and `pnpm e2e` have their own checks and use only local `dk_test` and `dk_e2e`. With normal development on staging, a mistaken `TEST_DATABASE_URL` or `E2E_DATABASE_URL` is still refused, but only by those checks. | Low      | None needed. Do not weaken them.                                                                      |
| R6  | Existing staging incident records (callbacks, consents, OTP rows) remain. Normal development on the same database adds more test-like data next to real customer data. Cleanup is not approved.                                              | High     | Owner decision on a separate development database or an approved cleanup.                             |
| R7  | Workstation runs Node v20.20.0 but the repository requires >=22. PostgreSQL 18 locally versus 16 in CI.                                                                                                                                      | Low      | Upgrade Node on the workstation.                                                                      |
| R8  | The staging schema state is unknown. Code expects migrations 001 to 008. Running the app against an older schema can fail at runtime. Migrating needs the write approval above and separate owner sign-off.                                  | Medium   | Run `migrate status` in an authorised session before development.                                     |
| R9  | Encryption and hashing keys in `.env` must match the keys used for the existing staging data. If they differ, existing encrypted fields cannot be read and new data cannot be matched to old data. Not checked, to avoid reading records.    | Medium   | Owner confirms the keys are the ones used by staging.                                                 |
| R10 | The real database name appears in the `db-guard.test.ts` fixtures from an earlier step. The host does not appear in any file.                                                                                                                | Low      | Replace with a fake name if the repository leaves the owner's control.                                |
| R11 | All work from every step is uncommitted in the working tree.                                                                                                                                                                                 | Medium   | Owner reviews and commits.                                                                            |

## 5. TLS review: `DATABASE_SSL=false`

Not changed, by instruction.

- The remote staging host is not local. With `DATABASE_SSL=false`, `db.ts` sends `ssl: false`, so the password
  exchange and all query data (including customer personal data and OTP rows) cross the network unencrypted. Anyone on
  the path between the workstation and the host could read or alter it.
- Risk is lower if the workstation sits in the same private network as the database, and higher over the public
  internet or shared Wi-Fi. This was not assessed because it needs the network topology.
- The application encrypts sensitive fields at rest with `DATA_ENCRYPTION_KEY`, which limits exposure of those
  fields, but connection metadata, other columns and the password still travel in clear text.
- To enable TLS later, the owner sets `DATABASE_SSL=true` in `.env`. `db.ts` then uses
  `{ rejectUnauthorized: true }`, so the server certificate must chain to a CA that Node trusts (for AWS RDS this
  means supplying the RDS CA bundle, for example through `NODE_EXTRA_CA_CERTS`). Do not put `sslmode=` in the URL: the
  `pg` connection-string parser would override the explicit `ssl` setting.
- The banner now makes the unencrypted state visible at every start.

## 6. Commands for a future authorised development session

These are written for PowerShell. None of them were run against staging in this step. Set the variables in the
shell only, never in `.env`.

1. Set the opt-in. Replace the placeholder with the exact staging host from the owner's records.

```powershell
$env:DEV_REMOTE_DB_HOST = '<exact staging database host>'
$env:DEV_REMOTE_DB_ACK = 'I_UNDERSTAND_THIS_WRITES_TO_STAGING'
```

2. Read-only connectivity check (a single `select 1`; the first place R2 would show up):

```powershell
pnpm --filter @dk/backend exec tsx --env-file-if-exists=.env src/database/check.ts --allow-remote-staging-db --readonly-db
```

3. Browse with read-only sessions (recommended default for a shared database):

```powershell
pnpm --filter @dk/backend dev:remote-staging:readonly
```

4. Only if the owner explicitly approves writes, start the normal read-write session:

```powershell
pnpm --filter @dk/backend dev:remote-staging
```

5. Migrations, seeds and staff creation on staging additionally need the separate approval phrase from the owner and
   the opt-in flag. Do not do this without written owner approval and a backup:

```powershell
$env:DEV_REMOTE_DB_WRITE_ACK = '<approval phrase held by the owner>'
pnpm --filter @dk/backend migrate:prod --allow-remote-staging-db
```

6. Clean up when finished:

```powershell
Remove-Item Env:DEV_REMOTE_DB_HOST, Env:DEV_REMOTE_DB_ACK, Env:DEV_REMOTE_DB_WRITE_ACK, Env:DEV_DB_READONLY -ErrorAction SilentlyContinue
```

Never run `pnpm test`, `pnpm e2e` or `migrate:rollback` in these sessions. They refuse non-local databases, and that
refusal must not be bypassed.

## 7. Restrictions honoured

- `apps/backend/.env` not changed (hash verified). No credentials changed or printed.
- No other database created for development. A throwaway local server was used for tests only and has been removed.
- The existing guard was not weakened. It gained new checks only.
- No connection to staging, no SQL, migration, seed, rollback or E2E against it, no reads or writes of its records.
- No commit, push, staging or deployment.
