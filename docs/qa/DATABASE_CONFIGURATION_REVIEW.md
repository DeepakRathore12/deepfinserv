# DeepFinserv — Database Configuration Review (No Changes)

Date: 2026-12-03. Question: how can the existing database configured in `apps/backend/.env` be used safely for normal application development?
This is a review only. No file other than this report was created or changed, no database was contacted, and no record was read.

## Short answer

- The database in `.env` is a **shared, remote database that behaves as staging**. It is not a development database, and nothing in the repository says otherwise.
- The database guard blocks it **because the host is not on this machine**. The database name plays no part in the block.
- **Tests and E2E can never use it.** They refuse it by design, and their first step would drop or truncate tables.
- For application development the **only configuration that works with this database without weakening the guard** is the explicit, three-part staging opt-in that already exists (`dev:remote-staging`). It needs no change to `.env` or to the guard. It also means every write the app makes goes to shared staging data, which is exactly how the Step 2A incident happened. I recommend it only for short, authorised sessions, not as the everyday setup.

## 1. The configured `DATABASE_URL` (credentials not shown)

Only the structure of the value was inspected, and the value itself was never printed.

| Property              | Value                                                                                                      |
| --------------------- | ---------------------------------------------------------------------------------------------------------- |
| Scheme                | `postgres`                                                                                                 |
| Host                  | A DNS name, not an IP and not loopback. Three labels. It is not an `*.rds.amazonaws.com` name. Hidden here |
| Port                  | 5432                                                                                                       |
| Database name         | `[REDACTED_STAGING_DB_NAME]`                                                                               |
| Login in the URL      | Yes (user and password, not shown)                                                                         |
| Query parameters      | None (no `host=`, `hostaddr=`, `sslmode` or other overrides)                                               |
| Host label markers    | Contains a **staging** marker and a **dev** marker. No production marker                                   |
| Database name markers | No staging marker, no production marker                                                                    |
| Shell overrides       | None: `DATABASE_URL`, `DEV_REMOTE_DB_HOST` and `DEV_REMOTE_DB_ACK` are not set in the current shell        |
| File last modified    | 2026-11-13 17:03, so the file has not been edited since before the QA work                                 |

Other values in `.env` that matter (non-secret ones shown, secrets listed as present only):

| Key                                                  | Value                           | Why it matters                                                                                        |
| ---------------------------------------------------- | ------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                           | `development`                   | The opt-in only works in development mode                                                             |
| `OTP_PROVIDER` / `OTP_ECHO`                          | `console` / `false`             | OTP codes are only logged, not sent as SMS. `OTP_ECHO=true` would be refused                          |
| `MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID`                | Empty                           | No real SMS can be sent from this configuration                                                       |
| `BUREAU_PROVIDER`                                    | `none`                          | No credit bureau calls                                                                                |
| `DATABASE_SSL`                                       | `false`                         | The connection to a remote host is configured without TLS. See risks                                  |
| `DATA_ENCRYPTION_KEY`, `HASH_PEPPER`, `TOKEN_SECRET` | Present                         | They must match the keys used for the data already in the database. Not verifiable without connecting |
| `PORT`, `CORS_ORIGINS`                               | `4000`, `http://localhost:3000` | The frontend dev server proxies to the API on 4000                                                    |

## 2. Host, name and environment classification

| Question                   | Answer                                                                                                                                                                                                                    |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Host: local or remote?     | **Remote.** It is not `localhost`, `127.0.0.1` or `::1`                                                                                                                                                                   |
| Database name              | `[REDACTED_STAGING_DB_NAME]`. It carries no environment marker, so the name alone cannot tell staging from production                                                                                                     |
| Environment classification | **Staging (shared, remote).** See section 5                                                                                                                                                                               |
| Application mode           | `NODE_ENV=development`, which describes the app process, not the database                                                                                                                                                 |
| Could it be production?    | Nothing indicates it. There is no production marker anywhere in the host or the name, and the owner has described it as staging. It cannot be _proven_ not to be production without connecting, which is not allowed here |

## 3. How the guard works (`apps/backend/src/config/db-guard.ts`)

| Rule                   | Applies to                                                                                                                           | Effect                                                                                                                                                                                                                                                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Test mode              | `NODE_ENV=test` or `OTP_ECHO=true`                                                                                                   | Local host and a database named `*_test` or `*_e2e` only                                                                                                                                                                                                                                                   |
| Destructive operations | `migrate:rollback`, backend test setup, E2E reset and cleanup                                                                        | Local host and a database named `*_dev`, `*_test` or `*_e2e` only. No override exists                                                                                                                                                                                                                      |
| Workstation runs       | Any run of the TypeScript source (`tsx`: `pnpm dev`, `migrate`, `seed`, `staff:create`, `db:check`) and `pnpm start` (`--local-dev`) | The host must be loopback, and a local database must not look like staging or production. A remote host is refused unless the three-part opt-in is complete                                                                                                                                                |
| Remote staging opt-in  | Workstation runs only, `NODE_ENV=development` only                                                                                   | Needs the `--allow-remote-staging-db` flag, `DEV_REMOTE_DB_HOST` equal to the exact host, and `DEV_REMOTE_DB_ACK` equal to the acknowledgement phrase. The host or database name must carry a staging marker and no production marker. A warning banner is printed. Production and test mode never qualify |

Workstation detection is keyed on how the process was started, not on `NODE_ENV`, so deployed processes (`node dist/server.js` under PM2 or Docker) keep using the database configured on the server.

## 4. Why the current configuration is blocked

1. `pnpm dev` runs `tsx watch … src/server.ts`, so it counts as a workstation run.
2. `env.ts` loads `DATABASE_URL` from `.env` and calls the guard before any database module is imported.
3. The host is not loopback, `NODE_ENV` is `development`, and the host has no production marker, so the guard checks whether the opt-in was requested. It was not, so it throws "refusing to use remote database host".
4. The process exits before a connection is attempted. Your running backend exited this way in Step 2C.

**What decides the block is the host alone.** The database name `[REDACTED_STAGING_DB_NAME]` is irrelevant to the decision. The refusal message prints the host name (not the password). Keep that in mind when sharing logs.

**Offline proof.** The real guard functions were run in-process against the real host from `.env`, with no connection and no network use. Output was redacted:

| Scenario                                                            | Outcome                   |
| ------------------------------------------------------------------- | ------------------------- |
| Plain `pnpm dev`                                                    | Refused                   |
| Opt-in flag only                                                    | Refused                   |
| Opt-in variables without the flag                                   | Refused                   |
| Flag, acknowledgement and a **wrong** host                          | Refused                   |
| Flag, acknowledgement and the **exact** host (`dev:remote-staging`) | **Allowed** (with banner) |
| Production mode with the full opt-in                                | Refused                   |
| Test mode (`NODE_ENV=test`)                                         | Refused                   |
| `OTP_ECHO=true`                                                     | Refused                   |
| Backend unit test setup (`assertLocalTestDatabase`)                 | Refused                   |
| `migrate:rollback` (`assertDisposableLocalDatabase`)                | Refused                   |

## 5. Staging, development or production?

Classification: **staging**, with moderate-to-high confidence. Evidence:

- The host name carries staging and dev markers and no production marker. The guard classifies it that way (section 1).
- You described it as the staging database when you issued Step 2C ("a remote staging database"), and Steps 2A and 2B treated it as staging.
- The incident data from Step 2A was found there, together with older 13 and 17 November rows that look like developer test data. That is consistent with a shared development and staging database.
- The repository documentation describes no development database. `docs/deployment-docker.md` describes a "Demo or staging (no SMS yet)" mode of the deployed stack, and `README.md` now treats shared staging as not for local use.
- Nothing in the repository or the documents ties this database to production. The deployment documents name RDS and the server `.env` for production, and this host is not an RDS name.

The classification could still be wrong in one respect: whether this staging database is _also_ used by anything customer-facing. That is not documented and cannot be learned without connecting.

## 6. Commands that need database access

| Command                                             | Needs a database | Writes                                                                       | Status with the current `.env`                                                                                        |
| --------------------------------------------------- | ---------------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev` (root) / `pnpm --filter @dk/backend dev` | Yes              | Yes, through the API                                                         | Backend refused. The frontend part starts but its API calls fail                                                      |
| `pnpm --filter @dk/backend start` (`--local-dev`)   | Yes              | Yes                                                                          | Refused                                                                                                               |
| `pnpm db:check`                                     | Yes              | No (`select 1`)                                                              | Refused                                                                                                               |
| `migrate`, `migrate:status`, `seed`, `staff:create` | Yes              | `migrate` changes the schema, `seed` and `staff:create` add rows             | Refused                                                                                                               |
| `migrate:rollback`                                  | Yes              | **Drops tables**                                                             | Refused by the guard in every mode                                                                                    |
| `pnpm -r test` (backend)                            | Yes              | Rolls back and recreates the schema                                          | Uses `TEST_DATABASE_URL` (default `dk_test` on localhost), **not** `.env`; refuses a remote URL                       |
| `pnpm e2e`                                          | Yes              | Resets the schema, truncates data tables                                     | Uses `E2E_DATABASE_URL`, not `.env`; refuses a remote URL                                                             |
| `pnpm --filter @dk/frontend dev`, `build`, `start`  | Indirectly       | No (public GET requests to the API on 4000 for catalogue, blog, SEO content) | If an API is running on 4000, the frontend reads through it; if none runs, builds log `ECONNREFUSED` and still finish |
| Build, typecheck, lint, Prettier                    | No               | No                                                                           | Unaffected                                                                                                            |
| `migrate:prod`, `seed:prod`, `staff:create:prod`    | Yes              | Schema and rows                                                              | **Not covered by the workstation guard.** See risk 1                                                                  |

## 7. Can unit tests or E2E use the existing database?

**No, and they should not under any configuration.**

- The backend suite's first action is to roll back every migration and rebuild the schema. Against this database that would drop the existing tables and their data. The suite also inserts, updates and deletes rows in every test.
- The E2E runner resets the schema and truncates tables, and its tests submit callbacks and applications. That is the Step 2A incident, repeated on purpose.
- Neither command reads `apps/backend/.env`, so they do not use this database by default. Both refuse a remote URL, and both refuse a database that is not named `*_test` or `*_e2e` (verified offline in section 4).
- "Without modifying existing records" is not achievable for tests: they exist to write and clean up.

Tests and E2E therefore need disposable local databases (`dk_test` and `dk_e2e`) regardless of what you decide for everyday development. That is separate from your decision not to create a dedicated development database.

## 8. Risks of using the existing database for development

1. **Unguarded built-in scripts.** `migrate:prod`, `seed:prod` and `staff:create:prod` run the built JavaScript with `--env-file-if-exists=.env`. They are not workstation runs, so the guard does not stop them. If someone runs `pnpm --filter @dk/backend migrate:prod` on this machine, it would change the schema of this remote database. (`rollback` is blocked in every mode, but `migrate` and `seed` are not.) These scripts were written for the server and should not be run here. Recommended follow-up, needs approval: make them refuse when `.env` points to a remote host outside a deployed environment.
2. **Every development action becomes a staging write.** Applying for a loan, requesting a callback, sending an OTP, logging in as staff (which writes session and lockout data) and creating staff accounts all insert or update shared rows. Test names and fake numbers will mix with the older rows and the incident records and make the cleanup harder.
3. **No transport encryption configured.** `DATABASE_SSL=false` for a remote database means the connection is not encrypted by this configuration. Whether the server forces TLS cannot be checked without connecting.
4. **Unknown schema state.** Whether migrations `001` to `008` have been applied to that database is unknown. A mismatch produces errors at runtime, and fixing it means running `migrate` against the shared database, which is a schema change that needs explicit approval.
5. **Encryption keys must match.** Mobile numbers and other fields are encrypted and hashed with the three keys in `.env`. If they differ from the keys that wrote the existing data, reads fail or, worse, new rows will be encrypted under different keys than the old ones.
6. **Credentials on a developer machine.** The staging password sits in a plain-text file in the project folder. The file is ignored by Git and Docker, but a leaked or shared copy of the folder exposes the database.
7. **The refusal message prints the host name.** It never prints the password, but log sharing exposes the host.
8. **The real database name `[REDACTED_STAGING_DB_NAME]` appears in the guard test fixtures** (`tests/db-guard.test.ts`). The name is not a credential, but it ties the repository to this database. Consider replacing it with a fake name before committing.
9. **Incident records are in this database.** The four callbacks, four consents and six OTP rows from Step 2A are still there and the cleanup is not approved. Any development session adds more look-alike rows.

## 9. Recommended safe configuration

The guard stays as it is, `.env` stays as it is, and no database is created.

**Recommendation A — the existing database, for authorised, supervised sessions only (works today, no change needed).**

- Keep `apps/backend/.env` unchanged.
- Use `dev:remote-staging` with the exact host and the acknowledgement phrase set in the shell, never in a file.
- Preconditions: Node 22, no other API running on port 4000, and everyone using the session knowing that it writes to shared staging.
- Working rules: use only fake test data, never run tests, E2E, `migrate:rollback` or any `*:prod` script on this machine, and close the shell afterwards so the variables disappear.
- Keep `OTP_PROVIDER=console`, `OTP_ECHO=false` and empty MSG91 values (already true), so no real SMS can be sent.

**Optional hardening for browse-only work (UNVERIFIED, requires approval to test because it connects to staging).** Setting `PGOPTIONS=-c default_transaction_read_only=on` in the shell before starting the API should make every session read-only, so public pages can be browsed and nothing can be written. node-postgres reads `PGOPTIONS`. This is a soft control: the app could override it, but it does not. Anything that writes (OTP, applications, callbacks, admin login) will fail while it is on. The hard version is a database role with read-only privileges, which means changing staging and needs a database administrator and explicit approval.

**Alternatives that would keep the data safe but were excluded by your instructions or need other approval**

| Option                                                                | Why it is not chosen now                                                                           |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Local `deepfinserv_dev` (the Step 2C default)                         | You do not want a separate database. It remains the safest everyday setup                          |
| Copy or snapshot of staging restored somewhere else                   | Reads existing records and creates another database. Needs your approval and infrastructure access |
| Weakening the guard (for example allowing remote hosts on `pnpm dev`) | Rejected. It would bring back the Step 2A failure mode                                             |

For tests and E2E, keep `dk_test` and `dk_e2e` as disposable local databases, whichever option you choose for development.

## 10. Commands required after explicit approval

None of these were run. Each connects to the shared staging database. PowerShell shown, because this is a Windows machine.

```powershell
# 0. Prerequisites: Node 22 or newer, and stop any running 'pnpm dev'.

# 1. Read-only connectivity check. 'select 1' only.
$env:DEV_REMOTE_DB_HOST = '<exact host copied from the DATABASE_URL line of apps/backend/.env>'
$env:DEV_REMOTE_DB_ACK  = 'I_UNDERSTAND_THIS_WRITES_TO_STAGING'
pnpm --filter @dk/backend exec tsx --env-file-if-exists=.env src/database/check.ts --allow-remote-staging-db

# 2. Optional, browse-only session (UNVERIFIED): block writes at the session level.
$env:PGOPTIONS = '-c default_transaction_read_only=on'

# 3. Start the API against the existing database (prints a warning banner), then the web app.
pnpm --filter @dk/backend dev:remote-staging
pnpm --filter @dk/frontend dev          # in a second terminal

# 4. When finished, in each terminal:
Remove-Item Env:DEV_REMOTE_DB_HOST, Env:DEV_REMOTE_DB_ACK, Env:PGOPTIONS -ErrorAction SilentlyContinue
```

Commands that need **separate** approval and are **not recommended** against this database: `migrate`, `migrate:status`, `seed`, `staff:create` (they would need the opt-in flag added and change or read staging), any `*:prod` script, `migrate:rollback` (refused regardless), `pnpm -r test` and `pnpm e2e` (refused regardless).

## 11. What this review did and did not do

Done: read `apps/backend/.env` locally to classify it (credentials not printed), read the guard code, scripts, documentation and earlier reports, and ran the real guard functions offline against the real host from `.env`. A temporary script used for that was deleted.

Not done: no connection to any database, no migration, seed, rollback, cleanup SQL or test, no change to `.env`, credentials or the guard, no database created, no record read, nothing staged, committed, pushed or deployed. The incident report is unmodified.
