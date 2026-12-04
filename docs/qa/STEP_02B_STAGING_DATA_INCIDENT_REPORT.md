# DeepFinserv - Step 2B: Staging Database Test Data Incident Report

**Date:** 2026-12-03
**Status:** Investigation complete. **No staging data was modified or deleted.** Cleanup is waiting for owner approval (section 5).
**Incident:** During Step 2A, Playwright E2E tests ran against a locally running backend whose `.env` points at the staging database.

## Summary

- The incident is **confirmed**. Four synthetic callback requests (name `Meera Shah`, city `Pune`) and four matching consent rows were created in staging at 11:37 to 11:38 IST on 2026-12-03. Six unverified OTP challenges from the same minutes are very likely test data as well.
- Nothing else was written in the incident window: no customers, leads, credit score requests, partner applications, grievances, audit log entries or staff sessions.
- **No genuine customer records were found.** Every OTP challenge and consent row in staging came from the loopback address, meaning a backend running on a developer machine, never from a public IP.
- **Urgent:** the four callbacks have status `open`, so they appear in the admin CRM queue and the dashboard "callbacks open" count. Their mobile numbers are random and could belong to real people. Staff must not call them. Cleanup should be done soon.
- The root cause was a configuration gap: nothing stopped the E2E suite, or a test-mode API, from using a remote database. Safeguards are now in place and tested (section 7).

## 1. Database configuration findings

| Area                       | Finding                                                                                                                                                                                                                                                                                               |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| How the database is chosen | `DATABASE_URL` from the process environment, validated in `apps/backend/src/config/env.ts` and used in `config/db.ts`. `pnpm dev` and `pnpm start` load `apps/backend/.env` with `--env-file-if-exists`.                                                                                              |
| Local `.env` (not edited)  | `apps/backend/.env` has `NODE_ENV=development` and a `DATABASE_URL` pointing at a **remote staging host**. So `pnpm dev` talks to staging by default. The host name is the only part recorded here. No password, key or connection string is printed in this report.                                  |
| Backend unit tests         | Use `TEST_DATABASE_URL`, falling back to `postgres://dk:dk@localhost:5432/dk_test`. This default is safe. **But `tests/global-setup.ts` rolled back every migration (drops all tables) on whatever URL it was given, with no check.** A wrong `TEST_DATABASE_URL` would have wiped a remote database. |
| E2E suite                  | `playwright.config.ts` defaulted to `http://localhost:3000` and started nothing. It tested whichever frontend and API were already listening. The frontend proxies `/api/v1` to `127.0.0.1:4000` by default.                                                                                          |
| What caused the incident   | A `pnpm dev` backend (`tsx src/server.ts`) was already on port 4000 and a Next.js server on 3000. My own servers could not bind, and I did not notice. The suite then used the existing stack.                                                                                                        |
| Could it happen again?     | **Yes, before this step.** No code compared the database host with a safe list, and `OTP_ECHO=true` could be combined with any database.                                                                                                                                                              |

## 2. Records identified and confidence level

Incident window used for queries: **2026-12-03 11:30 to 11:50 IST** (06:00 to 06:20 UTC). Timestamps below are IST. The database server clock and this machine's clock differ by roughly a quarter of a second, which is visible in the comparison with the local log.

### Evidence used (not name alone)

1. Exact timestamps, matching the Playwright run times in the local dev-server log (`POST /api/v1/callbacks` at 11:38:14 from a Windows Chrome and an Android "Pixel 7" user agent).
2. Consent rows written in the same transaction as each callback (same millisecond), with the same user agents (Playwright desktop and Pixel 7 profiles, Chrome 158).
3. The IP hash on every row equals the hash of the loopback address (`::ffff:127.0.0.1`), computed with the project's own pepper. This proves a local process made the requests.
4. Name and city exactly equal to the E2E values, and the callback form's default slot (`morning`) and product (`personal-loan`).
5. The API's own rate limiter headers in the log show four submissions in the window.
6. Playwright's `test-results` folder times match the run order.

### Classification

| Category                                    | Table            | Count     | Detail                                                                                                                                                                   |
| ------------------------------------------- | ---------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Confirmed test records**                  | `callbacks`      | 4         | 11:37:38 (x2) and 11:38:14 (x2), all signals above                                                                                                                       |
| **Confirmed test records**                  | `consents`       | 4         | `source=callback`, `purpose=contact`, no customer, same timestamps and hashes as the callbacks                                                                           |
| **Possible test records (high confidence)** | `otp_challenges` | 6         | `purpose=apply`, 11:37:10 to 11:37:56, loopback IP, never verified or consumed, all expired. They carry no name, so cannot be fingerprinted as strongly as the callbacks |
| **Genuine customer records**                | -                | 0         | None found. All rows in `otp_challenges` (12) and `consents` (8) come from the loopback address                                                                          |
| **Cannot be confidently classified**        | multiple         | see below | Created on 2026-11-13 and 2026-11-17 from the loopback address, outside the incident window                                                                              |

I expected up to 8 OTP challenges (apply tests, two projects, two runs) but found 6. I did not find out why. The second run's apply tests may have stopped earlier.

**Records that cannot be confidently classified** (not part of this incident, not proposed for deletion):

| Table            | Count | Created           | Notes                                                                        |
| ---------------- | ----- | ----------------- | ---------------------------------------------------------------------------- |
| `customers`      | 2     | 13 Nov and 17 Nov | Each has 1 lead                                                              |
| `leads`          | 2     | 13 Nov and 17 Nov | `personal-loan`, status `new`; one has 3 offer snapshots                     |
| `consents`       | 4     | 13 Nov and 17 Nov | `source=apply`, loopback IP, not a Playwright user agent                     |
| `otp_challenges` | 6     | 13 Nov and 17 Nov | 4 `apply` unverified, 1 `callback` verified, 1 `apply` verified and consumed |

These look like manual developer testing from a local backend connected to staging, which matches how `pnpm dev` is configured. Whether they are test data is an owner decision.

### Not affected

In the incident window: 0 customers, 0 leads, 0 credit score requests, 0 partner applications, 0 grievances, 0 audit log rows, 0 staff sessions. Table totals now: callbacks 4, OTP challenges 12, consents 8, customers 2, leads 2, everything else 0. All 4 callbacks in staging are the incident rows.

## 3. Read-only queries executed

Access method: a local Node script using the backend's `pg` client with the staging connection taken from `apps/backend/.env` inside the process. Safeguards:

- the session was opened with `default_transaction_read_only=on`, every query ran inside `BEGIN READ ONLY` and was ended with `ROLLBACK`,
- the script refused any statement that did not start with `SELECT` or `WITH`,
- output was limited to ids, timestamps, status values, 8-character hash prefixes and the synthetic name. Other people's names, mobiles and emails were never selected,
- no password, URL or key was printed. The script has been deleted.

| #   | Purpose                                                                                  | Result                                 |
| --- | ---------------------------------------------------------------------------------------- | -------------------------------------- |
| Q0  | Confirm the session is read-only                                                         | `read_only = on`                       |
| Q1  | Row counts of the main tables (run again at the end of Step 2B to prove nothing changed) | Same counts before and after           |
| Q2  | Callbacks created in the incident window                                                 | 4 rows                                 |
| Q3  | Callbacks with the E2E name and city at any time                                         | Same 4 rows, no older ones             |
| Q4  | Callbacks per day, last 10 days                                                          | 4 on 2026-12-03                        |
| Q5  | Consents in the window, with loopback and user agent classification                      | 4 rows                                 |
| Q6  | OTP challenges in the window                                                             | 6 rows                                 |
| Q7  | Loopback-IP rows outside the window                                                      | 6 OTP, 4 consents (13 to 17 Nov)       |
| Q8  | Other tables, counts in the window                                                       | All 0                                  |
| Q9  | Foreign keys referencing the candidate tables                                            | See section 4                          |
| Q10 | Do the callback mobile hashes appear elsewhere                                           | Only in the 4 consents and 4 callbacks |
| Q11 | Customers (hash prefixes only)                                                           | 2 rows                                 |
| Q12 | Leads (no personal columns)                                                              | 2 rows                                 |
| Q13 | Consents outside the window                                                              | 4 rows                                 |
| Q14 | OTP challenges outside the window                                                        | 6 rows                                 |
| Q15 | Staff user counts by role                                                                | 2 admin, 1 seo_manager                 |

### Queries for the owner to re-run

Run in `psql` against staging, in a read-only session. Nothing here changes data.

```sql
BEGIN READ ONLY;

-- Callbacks in the incident window
SELECT id, created_at AT TIME ZONE 'Asia/Kolkata' AS created_ist, status, slot, product_slug, city,
       left(mobile_hash, 8) AS mobile_hash8
  FROM callbacks
 WHERE created_at >= '2026-12-03 11:30:00+05:30' AND created_at < '2026-12-03 11:50:00+05:30'
 ORDER BY created_at;

-- Consents in the window (user agent shown only as a class)
SELECT id, customer_id IS NULL AS no_customer, purpose, source, granted_at AT TIME ZONE 'Asia/Kolkata' AS granted_ist,
       left(mobile_hash, 8) AS mobile_hash8, left(ip_hash, 8) AS ip_hash8,
       CASE WHEN user_agent ILIKE '%Pixel 7%' THEN 'Android Pixel 7 Chrome'
            WHEN user_agent ILIKE '%Windows NT 10.0%' AND user_agent ILIKE '%Chrome/158%' THEN 'Windows Chrome 158'
            ELSE 'other' END AS ua_class
  FROM consents
 WHERE granted_at >= '2026-12-03 11:30:00+05:30' AND granted_at < '2026-12-03 11:50:00+05:30'
 ORDER BY granted_at;

-- OTP challenges in the window
SELECT id, purpose, created_at AT TIME ZONE 'Asia/Kolkata' AS created_ist, attempts,
       verified_at IS NOT NULL AS verified, consumed_at IS NOT NULL AS consumed, expires_at < now() AS expired,
       left(mobile_hash, 8) AS mobile_hash8, left(ip_hash, 8) AS ip_hash8
  FROM otp_challenges
 WHERE created_at >= '2026-12-03 11:30:00+05:30' AND created_at < '2026-12-03 11:50:00+05:30'
 ORDER BY created_at;

-- Foreign keys that point at the candidate tables
SELECT conrelid::regclass AS child_table, conname, confrelid::regclass AS parent_table, confdeltype
  FROM pg_constraint
 WHERE contype = 'f' AND confrelid::regclass::text IN ('callbacks', 'otp_challenges', 'consents', 'customers', 'leads');

ROLLBACK;
```

## 4. Records requiring owner verification

Please confirm before cleanup:

1. **The 6 OTP challenges.** They are expired and unverified, so deleting them has no business effect, but they are classified as "possible" rather than "confirmed". If anyone else ran a local backend against staging between 11:37:00 and 11:38:00 IST on 2026-12-03, tell me.
2. **The 4 callbacks.** Confirm that none of them has been picked up, called, or assigned by staff in the admin area.
3. **The older rows (13 and 17 Nov).** Decide whether they are developer test data. They are **not** in the cleanup plan.
4. **Retention.** Whether the project wants a retention rule or audit note for deleted consent rows. The 4 consent rows are test records for synthetic numbers, but they are part of the consent log.

### Records proposed for cleanup (all confirmed or high-confidence)

#### `callbacks` (4 rows)

| Primary key                      | Created (IST) | Reason                                                             |
| -------------------------------- | ------------- | ------------------------------------------------------------------ |
| `[REDACTED_STAGING_RECORD_ID_1]` | 11:37:38.312  | E2E name and city, Pixel 7 consent, loopback IP, in the run window |
| `[REDACTED_STAGING_RECORD_ID_2]` | 11:37:38.316  | Same, desktop Chrome profile                                       |
| `[REDACTED_STAGING_RECORD_ID_3]` | 11:38:14.242  | Same, Pixel 7. Matches the local log entry for the request         |
| `[REDACTED_STAGING_RECORD_ID_4]` | 11:38:14.246  | Same, desktop Chrome                                               |

Related records: one `consents` row each (same `mobile_hash`). Referential dependencies: **none**. No foreign key references `callbacks`. The table only references `products` (parent), which is not touched.

#### `consents` (4 rows)

| Primary key                      | Created (IST) | Linked callback (mobile hash prefix)                          | Reason                                                                               |
| -------------------------------- | ------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `[REDACTED_STAGING_RECORD_ID_5]` | 11:37:38.312  | `[REDACTED_STAGING_RECORD_ID_1]` (`[REDACTED_HASH_PREFIX_1]`) | `source=callback`, `customer_id` null, same transaction as the callback, loopback IP |
| `[REDACTED_STAGING_RECORD_ID_6]` | 11:37:38.316  | `[REDACTED_STAGING_RECORD_ID_2]` (`[REDACTED_HASH_PREFIX_2]`) | Same                                                                                 |
| `[REDACTED_STAGING_RECORD_ID_7]` | 11:38:14.242  | `[REDACTED_STAGING_RECORD_ID_3]` (`[REDACTED_HASH_PREFIX_3]`) | Same                                                                                 |
| `[REDACTED_STAGING_RECORD_ID_8]` | 11:38:14.246  | `[REDACTED_STAGING_RECORD_ID_4]` (`[REDACTED_HASH_PREFIX_4]`) | Same                                                                                 |

Dependencies: no foreign key references `consents`. `customer_id` is null, so no customer is involved.

#### `otp_challenges` (6 rows, possible test, high confidence)

| Primary key                       | Created (IST) | Reason                                                |
| --------------------------------- | ------------- | ----------------------------------------------------- |
| `[REDACTED_STAGING_RECORD_ID_9]`  | 11:37:10.461  | `apply`, loopback IP, unverified, unconsumed, expired |
| `[REDACTED_STAGING_RECORD_ID_10]` | 11:37:10.548  | Same                                                  |
| `[REDACTED_STAGING_RECORD_ID_11]` | 11:37:17.198  | Same                                                  |
| `[REDACTED_STAGING_RECORD_ID_12]` | 11:37:17.614  | Same                                                  |
| `[REDACTED_STAGING_RECORD_ID_13]` | 11:37:56.517  | Same                                                  |
| `[REDACTED_STAGING_RECORD_ID_14]` | 11:37:56.746  | Same                                                  |

Dependencies: no foreign key references `otp_challenges`. No customer or lead exists for these mobile hashes (Q8, Q10).

**Foreign key summary (Q9):** the only constraints that point at the candidate tables are `consents`, `credit_score_requests` and `leads` to `customers`, and `applications`, `lead_notes` and `offer_snapshots` to `leads`, all `ON DELETE CASCADE`. None of the rows above touch `customers` or `leads`, so **no cascading deletes can occur**.

## 5. Proposed cleanup SQL (not executed)

Wait for owner approval. It is written to be safe even if run in the wrong place: it checks that exactly the expected rows exist with the expected fingerprints, deletes by primary key, and does not commit until you do.

```sql
-- REDACTED TEMPLATE ONLY: staging UUIDs replaced with non-executable placeholders for version-control safety.
\set ON_ERROR_STOP on
BEGIN;

DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM callbacks
   WHERE id IN ('[REDACTED_STAGING_RECORD_ID_1]', '[REDACTED_STAGING_RECORD_ID_2]',
                '[REDACTED_STAGING_RECORD_ID_3]', '[REDACTED_STAGING_RECORD_ID_4]')
     AND name = 'Meera Shah' AND city = 'Pune'
     AND created_at >= '2026-12-03 11:30:00+05:30' AND created_at < '2026-12-03 11:50:00+05:30';
  IF n <> 4 THEN RAISE EXCEPTION 'callbacks: expected 4 matching rows, found %', n; END IF;

  SELECT count(*) INTO n FROM consents
   WHERE id IN ('[REDACTED_STAGING_RECORD_ID_5]', '[REDACTED_STAGING_RECORD_ID_6]',
                '[REDACTED_STAGING_RECORD_ID_7]', '[REDACTED_STAGING_RECORD_ID_8]')
     AND customer_id IS NULL AND source = 'callback' AND purpose = 'contact'
     AND mobile_hash IN (SELECT mobile_hash FROM callbacks
                          WHERE id IN ('[REDACTED_STAGING_RECORD_ID_1]', '[REDACTED_STAGING_RECORD_ID_2]',
                                       '[REDACTED_STAGING_RECORD_ID_3]', '[REDACTED_STAGING_RECORD_ID_4]'));
  IF n <> 4 THEN RAISE EXCEPTION 'consents: expected 4 matching rows, found %', n; END IF;

  SELECT count(*) INTO n FROM otp_challenges
   WHERE id IN ('[REDACTED_STAGING_RECORD_ID_9]', '[REDACTED_STAGING_RECORD_ID_10]',
                '[REDACTED_STAGING_RECORD_ID_11]', '[REDACTED_STAGING_RECORD_ID_12]',
                '[REDACTED_STAGING_RECORD_ID_13]', '[REDACTED_STAGING_RECORD_ID_14]')
     AND purpose = 'apply' AND verified_at IS NULL AND consumed_at IS NULL
     AND created_at >= '2026-12-03 11:37:00+05:30' AND created_at < '2026-12-03 11:38:00+05:30';
  IF n <> 6 THEN RAISE EXCEPTION 'otp_challenges: expected 6 matching rows, found %', n; END IF;
END $$;

-- Children first. Each statement must report the row count shown.
DELETE FROM consents WHERE id IN ('[REDACTED_STAGING_RECORD_ID_5]', '[REDACTED_STAGING_RECORD_ID_6]',
                                  '[REDACTED_STAGING_RECORD_ID_7]', '[REDACTED_STAGING_RECORD_ID_8]');      -- DELETE 4
DELETE FROM callbacks WHERE id IN ('[REDACTED_STAGING_RECORD_ID_1]', '[REDACTED_STAGING_RECORD_ID_2]',
                                   '[REDACTED_STAGING_RECORD_ID_3]', '[REDACTED_STAGING_RECORD_ID_4]');     -- DELETE 4
DELETE FROM otp_challenges WHERE id IN ('[REDACTED_STAGING_RECORD_ID_9]', '[REDACTED_STAGING_RECORD_ID_10]',
                                        '[REDACTED_STAGING_RECORD_ID_11]', '[REDACTED_STAGING_RECORD_ID_12]',
                                        '[REDACTED_STAGING_RECORD_ID_13]', '[REDACTED_STAGING_RECORD_ID_14]'); -- DELETE 6

-- Expected afterwards: callbacks 0, otp_challenges 6, consents 4, customers 2, leads 2 (the older 13 to 17 Nov rows).
SELECT (SELECT count(*) FROM callbacks) AS callbacks, (SELECT count(*) FROM otp_challenges) AS otp,
       (SELECT count(*) FROM consents) AS consents, (SELECT count(*) FROM customers) AS customers,
       (SELECT count(*) FROM leads) AS leads;

-- Review the numbers above, then run exactly one of:
-- COMMIT;
-- ROLLBACK;
```

If the OTP rows should be left until verified, remove the `otp_challenges` check and `DELETE` and the expected counts.

If the owner prefers to keep the callbacks for the CRM history, the alternative is to close them instead (`UPDATE callbacks SET status = 'closed' WHERE id IN (...)`). That is an update, was not run, and keeps the rows (with random phone numbers) in the database.

**Interim step if cleanup is delayed:** tell staff not to call the four `Meera Shah` callbacks.

## 6. Backup recommendations

Before running the cleanup:

1. **Preferred:** take a manual snapshot of the staging database (for example an RDS snapshot) and note its id in the change record.
2. **Targeted export** of just the affected rows, from a trusted machine:

```sql
-- REDACTED TEMPLATE ONLY: staging UUIDs replaced with non-executable placeholders.
\copy (SELECT * FROM callbacks WHERE id IN ('[REDACTED_STAGING_RECORD_ID_1]', '[REDACTED_STAGING_RECORD_ID_2]', '[REDACTED_STAGING_RECORD_ID_3]', '[REDACTED_STAGING_RECORD_ID_4]')) TO 'incident_callbacks.csv' CSV HEADER
\copy (SELECT * FROM consents WHERE id IN ('[REDACTED_STAGING_RECORD_ID_5]', '[REDACTED_STAGING_RECORD_ID_6]', '[REDACTED_STAGING_RECORD_ID_7]', '[REDACTED_STAGING_RECORD_ID_8]')) TO 'incident_consents.csv' CSV HEADER
\copy (SELECT * FROM otp_challenges WHERE id IN ('[REDACTED_STAGING_RECORD_ID_9]', '[REDACTED_STAGING_RECORD_ID_10]', '[REDACTED_STAGING_RECORD_ID_11]', '[REDACTED_STAGING_RECORD_ID_12]', '[REDACTED_STAGING_RECORD_ID_13]', '[REDACTED_STAGING_RECORD_ID_14]')) TO 'incident_otp_challenges.csv' CSV HEADER
```

3. Mobile numbers are stored encrypted (`mobile_enc`) and hashed, so the exports contain ciphertext, not plain numbers. Treat them as confidential anyway: keep them in a restricted location, do not commit them to the repository, and delete them after a short agreed period (for example 7 days after the cleanup is verified).
4. After the cleanup, re-run the verification query in section 5 and record the counts.

## 7. E2E isolation safeguards implemented

All changes are in the repository and are uncommitted. No environment file with real credentials was changed. `apps/backend/.env.example` got one comment line.

| Requirement                                 | Implementation                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Dedicated local E2E database                | `E2E_DATABASE_URL`, default `postgres://dk:dk@localhost:5432/dk_e2e`. No `.env` file is read. The schema is reset before each run.                                                                                                                                                                                                                                             |
| Explicit test environment check             | New `apps/backend/src/config/db-guard.ts`. A URL is accepted only if it is postgres, on `localhost`, `127.0.0.1` or `::1`, has no `host`, `hostaddr`, `port`, `service`, `dbname` or `user` query override, is not a multi-host list, and the database name ends in `_test` or `_e2e`. Error messages contain only the host and database name, never the user or password.     |
| Fail-fast against staging and production    | The API (`env.ts`) refuses to start with `NODE_ENV=test` **or `OTP_ECHO=true`** unless the database passes the guard. The backend tests' `global-setup.ts` runs the guard before its destructive rollback. The E2E runner runs it before it connects to anything. Playwright's `global-setup.ts` refuses unless the API reports test mode.                                     |
| Synthetic test data                         | New `apps/frontend/e2e/data.ts`. Names start with `Testuser`, emails end in `@example.test`, city `Testville`, and mobiles come from the fixed prefix `90000`. The real-looking `Meera Shah`, `Asha Verma` and similar names are gone from the spec.                                                                                                                           |
| Separate frontend and backend configuration | `apps/backend/scripts/e2e-stack.ts` starts its own API with an explicit environment (random keys each run, `OTP_ECHO=true`, `NODE_ENV=test`) and its own frontend built into `.next-e2e` via a new `NEXT_DIST_DIR` setting. Only an allow-list of shell variables is passed on, so `DATABASE_URL`, `TEST_DATABASE_URL`, `API_INTERNAL_URL` and `NEXT_PUBLIC_*` do not leak in. |
| Dedicated free ports                        | API 4100, frontend 3100. If either is busy the run stops. Ports 80, 443, 3000, 4000 and 5432 are refused. An existing server is never reused.                                                                                                                                                                                                                                  |
| Cleanup limited to the test DB              | After the run, the runner truncates only the data tables (OTP, consents, customers, callbacks and so on, with cascade) and only after re-validating the URL. Reference data (products, lenders, rate cards) stays.                                                                                                                                                             |
| Stop if the environment cannot be verified  | Direct `playwright test` now fails immediately (no `E2E_RUN_ID`), the frontend `e2e` script only prints an instruction, and `pnpm e2e` at the repository root is the single entry point. Any failed check exits before a browser opens.                                                                                                                                        |

Other changes: `next.config.ts` (`distDir` from `NEXT_DIST_DIR`, default `.next`), the health endpoint adds `"mode":"test"` only in test mode, `.gitignore`, `.dockerignore`, `.prettierignore`, ESLint ignore for `.next-e2e`, `apps/backend/tsconfig.json` includes `scripts`, and a README section "End-to-end tests". The runner restores `next-env.d.ts` and `tsconfig.json`, which Next.js rewrites when the dist directory changes.

## 8. Tests executed and actual results

Database for all tests below: a temporary local PostgreSQL 18 on `127.0.0.1:55432`, stopped and deleted afterwards. Staging was **not** used for any test.

| Test                                                                                                                    | Result                                                                                                                       |
| ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| New unit tests for the guard (`tests/db-guard.test.ts`): accepted and refused URLs, no secret in errors, test-mode rule | **PASS**, 24 tests                                                                                                           |
| Backend suite                                                                                                           | **PASS** 66/66 (previously 42, plus 24 guard tests)                                                                          |
| Shared tests                                                                                                            | **PASS** 15/15                                                                                                               |
| Frontend unit tests                                                                                                     | **PASS** 9/9                                                                                                                 |
| `pnpm -r typecheck`, frontend lint, `prettier --check .`                                                                | **PASS**                                                                                                                     |
| Frontend production build, default settings and with `NEXT_DIST_DIR=.next-e2e`                                          | **PASS** both                                                                                                                |
| Vitest with a remote `TEST_DATABASE_URL` (fake host)                                                                    | **Refused** before any connection, error shows the host only, password not printed                                           |
| Runner `--check`, default settings, and with shell `DATABASE_URL`/`TEST_DATABASE_URL` set to a remote fake              | **PASS**, those variables are ignored                                                                                        |
| Runner: remote host, local host with non-test database name, `?host=` override                                          | **Refused** (exit 2), no password in output                                                                                  |
| Runner: ports 3000 and 4000 requested                                                                                   | **Refused** (reserved)                                                                                                       |
| Runner: port 4100 already occupied                                                                                      | **Refused**, no server reused                                                                                                |
| API with `NODE_ENV=test` and a remote database                                                                          | **Refused at startup**                                                                                                       |
| API with `OTP_ECHO=true` and a remote database                                                                          | **Refused at startup**                                                                                                       |
| API with `NODE_ENV=test` and a local database named `postgres`                                                          | **Refused at startup**                                                                                                       |
| Direct `playwright test` with no runner variables                                                                       | **Refused** by global setup                                                                                                  |
| Playwright with base URL on port 3000, or a non-local host                                                              | **Refused** by global setup                                                                                                  |
| Incident replay: an API in normal (development) mode behind the base URL                                                | **Refused** ("not running in test mode")                                                                                     |
| Full isolated run, `pnpm e2e` with Chrome (`E2E_BROWSER_CHANNEL=chrome`)                                                | **PASS: 12 passed, 2 skipped** (the 2 skips are the known paused credit-score submission flow). 14 tests, desktop and mobile |
| Cleanup behavior: callbacks observed in `dk_e2e` during a callback-only run                                             | 1 row seen during the run, **0 after cleanup**; all data tables 0 afterwards; products (9) and rate cards (27) kept          |
| Isolation: staging counts before and after the Step 2B work                                                             | **Unchanged** (callbacks 4, OTP 12, consents 8, customers 2, leads 2)                                                        |
| Runner leftovers                                                                                                        | Ports 3100 and 4100 free afterwards, `next-env.d.ts` and `tsconfig.json` unchanged in git                                    |

## 9. Remaining risks

1. **Cleanup not done.** The four test callbacks are still `open` in staging and can reach staff. This is the most urgent item.
2. **`pnpm dev` still connects to staging by default** through `apps/backend/.env`. I did not change that file. Anyone who uses the dev server and the app manually writes real-looking rows to staging. Consider a local database for development, or a visible warning.
3. **The guard covers test mode only.** Plain development mode (`NODE_ENV=development`) with a remote database is still allowed, by design, so the pre-existing 13 and 17 November rows could happen again from manual use.
4. **`OTP_ECHO=true` now needs a local database.** If someone deliberately uses echo on a shared staging server for manual QA, it will no longer start. That matches the intent here, but confirm it suits your staging workflow.
5. **The 6 OTP rows are classified "possible".** They should be confirmed by the owner (section 4).
6. **Older rows (13 and 17 November)** remain unclassified.
7. **Frontend builds contact the running API.** `next build` fetches content from `API_INTERNAL_URL` (default port 4000). The default frontend builds run during Steps 2A and 2B probably made read-only GET requests to the API on port 4000, which uses staging (not verified request by request). No write was involved. The E2E build uses its own test API instead.
8. **Node version:** this machine runs Node 20 while the project requires 22 or newer. Everything above passed anyway.
9. **Not yet committed.** All Step 2B changes are working-tree changes together with earlier steps.
10. **CI:** the E2E job is not part of CI. `pnpm e2e` needs a local PostgreSQL with a `dk_e2e` database (`createdb dk_e2e`) and a browser.

## 10. Restrictions followed

No staging record was deleted or updated, no destructive SQL was run against any shared database, no tables were truncated outside the disposable local database, and no E2E test was run against staging or production after the incident. No deployment, no infrastructure changes, no credentials or customer PII in this report. I am stopping here and waiting for owner approval before any staging cleanup.
