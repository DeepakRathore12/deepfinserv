# DeepFinserv - Step 2G: Staging TLS and Connection Readiness Audit

Date: 3 December 2026. Status: audit complete, offline tests pass. Nothing was committed, pushed, staged or deployed.
No source file under `apps/backend/src` was changed in this step. The only repository changes are one new test file,
a comment block in `apps/backend/.env.example`, and this report.

## 1. Summary

| #   | Objective                                | Result                                                                                                                                               |
| --- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Inspect the current TLS configuration    | `DATABASE_SSL=false`: the staging connection is not encrypted. Whether the staging server offers TLS is **not known** (it needs a connection).       |
| 2   | Identify the hosting provider            | Project documents say AWS RDS for PostgreSQL 16, for production. The staging host name is **not** an RDS or other known managed-provider name.       |
| 3   | Required CA certificate                  | Cannot be fixed until the owner confirms the provider. Section 4 gives the rule for each case.                                                       |
| 4   | Review the `DATABASE_SSL` implementation | Sound by itself (`rejectUnauthorized: true`). Two ways around it exist (findings F2 and F3).                                                         |
| 5   | How `NODE_EXTRA_CA_CERTS` can be set     | Only in the shell or service environment before `node` starts. **Putting it in `.env` does not work** (tested).                                      |
| 6   | Does the pool verify certificates        | Yes. Tested through knex, which is the pool the application uses.                                                                                    |
| 7   | Review the read-only implementation      | Works over TLS and with a pool. It is a soft control. A privilege-based read-only role is the real control.                                          |
| 8   | Document a dedicated read-only role      | Section 6. SQL is written out and **not run**.                                                                                                       |
| 9   | Keys are not changed                     | Confirmed. `.env` SHA-256 identical at the start and end of this step; crypto code and key schema unchanged; the three keys decode to 32 bytes each. |
| 10  | Node.js >=22                             | Required everywhere in the repo. This workstation runs v20.20.0. Section 8 shows what breaks on Node 20.                                             |

## 2. Findings

| ID  | Finding                                                                                                                                                                                                                                                                                                                                                                                                                            | Severity | Status                                                          |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | --------------------------------------------------------------- |
| F1  | Staging connects with `DATABASE_SSL=false`. Password exchange and query data (customer data, OTP rows) cross the network in clear text.                                                                                                                                                                                                                                                                                            | High     | Open. Needs owner approval (section 11).                        |
| F2  | A `sslmode` in `DATABASE_URL` silently replaces the `ssl` setting built from `DATABASE_SSL`. `sslmode=no-verify` or `uselibpqcompat=true&sslmode=require` turns certificate verification off. `sslmode=disable` turns TLS off. The database guard does not look at these parameters. Tested with a fake server and with the real `db:check` entry point. The current staging URL has no query string, so it is not affected today. | Medium   | Open. Fix needs approval; tests record current behaviour.       |
| F3  | `NODE_EXTRA_CA_CERTS` cannot be supplied through `.env` or `--env-file`. Node reads it once at process start, before env files load. The development scripts use `--env-file-if-exists=.env`, so an owner who adds the variable there would still get certificate errors and might then be tempted to turn verification off.                                                                                                       | Medium   | Open. Documented in `.env.example` in this step.                |
| F4  | When a certificate check fails, `db:check` and the API print `Could not connect ... (error code UNABLE_TO_VERIFY_LEAF_SIGNATURE). Check that PostgreSQL is running and DATABASE_URL is correct.` That message points the developer away from the real cause. Knex also logs an `Acquire connection error` line.                                                                                                                    | Low      | Open. Small change in `explainConnectionError`; needs approval. |
| F5  | The PM2 + RDS route in `docs/deployment.md` does not provide the RDS CA to Node. `ecosystem.config.cjs` sets only `NODE_ENV` and `PORT`, and `api.env` cannot carry `NODE_EXTRA_CA_CERTS` (F3). Only the Docker image sets it (`backend.Dockerfile`). With `DATABASE_SSL=true`, the PM2 route should fail certificate verification against RDS. Not tested on a real host.                                                         | Medium   | Open. Affects production deployment documentation, not staging. |
| F6  | `docs/deployment.md` tells the owner to put `sslmode=require` in `DATABASE_URL`. With the installed driver (`pg-connection-string` 2.14.1) `require` is treated as `verify-full`, so it verifies, but it also depends on F2 behaviour and on the driver version.                                                                                                                                                                   | Low      | Open. Documentation wording.                                    |
| F7  | The Docker image downloads the RDS CA bundle with `ADD <url>` and no checksum, so the trust anchor depends on one HTTPS fetch at build time.                                                                                                                                                                                                                                                                                       | Low      | Open. Optional pinning.                                         |
| F8  | A host name that is only an alias for an RDS endpoint (a CNAME on a custom domain) will fail host-name verification, because RDS certificates list the RDS endpoint names. Connecting by IP address fails for the same reason.                                                                                                                                                                                                     | Info     | Applies if the staging host is such an alias.                   |

## 3. Current TLS configuration

Facts below were read from the code, the documents and `apps/backend/.env` without printing credentials or the host.

| Item                                 | Value                                                                                                                                |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_SSL` in `.env`             | `false`                                                                                                                              |
| `NODE_EXTRA_CA_CERTS` in `.env`      | Not set. Not set in the shell either.                                                                                                |
| Query string on `DATABASE_URL`       | None (no `sslmode`, no `sslrootcert`)                                                                                                |
| What `db.ts` does with it            | `false` gives `ssl: false`. `true` gives `ssl: { rejectUnauthorized: true }`. No other TLS settings, no `ca` option.                 |
| Pool                                 | knex with `pool: { min: 2, max: 10 }`. Every pooled connection is built from the same connection object, so the TLS setting applies. |
| Startup banner                       | States `TLS: OFF` or `TLS: ON` (added in Step 2F)                                                                                    |
| Server side (`ssl`, `rds.force_ssl`) | **Not known.** Reading it needs a connection to staging, which this step forbids.                                                    |

Result: a development connection to staging today is plain text. If the staging server does not offer TLS, simply
turning `DATABASE_SSL` on will fail. That cannot be checked offline.

## 4. Hosting provider and required CA

### 4.1 What the project says

- `docs/deployment.md`, `docs/deployment-docker.md`, `docs/database.md` and the root `.env.example` all describe **AWS
  RDS for PostgreSQL 16** (private subnet, `rds.force_ssl=1`, `DATABASE_SSL=true`, backups).
- `infra/docker/backend.Dockerfile` downloads `https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem` and
  sets `NODE_EXTRA_CA_CERTS` to it. This is the only place the CA is wired in.
- `docker-compose.prod.yml` passes `DATABASE_SSL` through (default `false`, for the Docker-hosted database).

### 4.2 What the staging host looks like

The host in `apps/backend/.env` is a three-label custom DNS name. It does not end in `.rds.amazonaws.com`,
`amazonaws.com`, or the suffix of any common managed provider I checked, and it is not an IP address. The name is not
repeated here on purpose. So:

- The staging database **may** be an RDS instance behind a custom DNS alias, a self-managed PostgreSQL server, or a
  provider with a custom domain. The project files do not say which.
- Provider is therefore **unconfirmed**. The owner must state it (section 12, blocker B1).

### 4.3 CA requirement by case

| If staging is...                                       | CA file needed                                                                                                                                                                                 | Notes                                                                                                  |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| AWS RDS, connected by its RDS endpoint name            | Amazon RDS CA bundle: `global-bundle.pem`, or the regional bundle (for example the `ap-south-1` one) from `truststore.pki.rds.amazonaws.com`. The Docker image already uses the global bundle. | Download it yourself and check it against AWS documentation. Do not copy it from an untrusted source.  |
| AWS RDS, connected through a custom alias              | Same bundle, **plus** a connection by the RDS endpoint name instead of the alias.                                                                                                              | Host-name verification will fail on the alias (F8). Do not work around this by disabling verification. |
| Self-managed PostgreSQL                                | The issuing CA certificate of the server's certificate (public CA, or the organisation's private CA). Ask whoever runs the server for the CA file, not the server certificate itself.          | The server certificate must name the host used in `DATABASE_URL` (subject alternative name).           |
| Other managed provider                                 | The CA file the provider publishes for its Postgres service.                                                                                                                                   | Use the host name the provider documents.                                                              |
| Server certificate from a public CA (for example ACME) | Nothing. Node already trusts public CAs.                                                                                                                                                       | Still needs `DATABASE_SSL=true`.                                                                       |

Rules that apply in every case:

- Use a CA **bundle or root**, in PEM format, as a file on the workstation. Keep it outside the repository.
- Connect with the exact host name that appears in the server certificate. The offline tests show that a trusted
  certificate for another name is refused (`ERR_TLS_CERT_ALTNAME_INVALID`).
- Never set `NODE_TLS_REJECT_UNAUTHORIZED=0`, `rejectUnauthorized: false`, `sslmode=no-verify` or
  `sslmode=disable`.

## 5. `DATABASE_SSL` implementation and `NODE_EXTRA_CA_CERTS`

### 5.1 Implementation review

`apps/backend/src/config/db.ts` builds `{ connectionString, ssl, options? }`. With `DATABASE_SSL=true`, `ssl` is
`{ rejectUnauthorized: true }`, which checks the certificate chain against Node's trust store **and** the host name.
No `ca` option is passed, so trust comes from Node's built-in public CAs plus `NODE_EXTRA_CA_CERTS`. That is the right
design: the CA is supplied by the environment and verification is never switched off in code.

Weak points (see F2, F3, F4):

- The pg driver merges the parsed URL **over** the config. A `sslmode` in the URL therefore wins over `DATABASE_SSL`.
- The `PGSSLMODE` environment variable has no effect here, because `ssl` is always explicitly set (false or object).

### 5.2 How `NODE_EXTRA_CA_CERTS` works (tested on Node 22.23.5)

| How the variable is supplied                     | Result                         |
| ------------------------------------------------ | ------------------------------ |
| Set in the shell before `node` or `pnpm` starts  | Works. Connection verified.    |
| Only inside `.env` loaded with `--env-file`      | **Does not work.** Cert error. |
| Assigned to `process.env` inside the running app | **Does not work.** Cert error. |

So for development the variable must be set in the PowerShell session that starts the API. For servers it must be in
the process manager or container environment. For the Docker image it already is. For PM2 it is missing (F5).

The tests also confirm the effect is scoped: trusting one CA does not make a certificate from a different CA valid.

## 6. Read-only connection implementation and a dedicated read-only role

### 6.1 Review of the Step 2F implementation

- `--readonly-db` / `DEV_DB_READONLY=1` add `-c default_transaction_read_only=on` to the connection options.
- Verified in this step to work **over a verified TLS connection**, with a real PostgreSQL (TLS 1.3, read-only `on`,
  `create table` refused with `25006`) and in the fake-server tests.
- It is a soft control. A session can run `SET default_transaction_read_only = off`, and a role that holds write
  privileges can still write. The application never does this, but a mistake or a pasted SQL snippet could.
- A read-only database **role** removes that gap because the server refuses writes regardless of session settings.

### 6.2 Requirements for a dedicated read-only role

These are the owner's or database administrator's to carry out. Nothing here was run.

1. A separate login role, for example `dk_readonly`, with its own generated password, not the application or master
   password. Store it in the owner's password manager.
2. `LOGIN` only: `NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`, and not a member of any role that can
   write.
3. `CONNECT` on the one database, `USAGE` on schema `public`, `SELECT` only on named tables. No `INSERT`, `UPDATE`,
   `DELETE`, `TRUNCATE`, `CREATE`, no sequence `USAGE` or `UPDATE`.
4. Role-level default `default_transaction_read_only = on` as a second layer.
5. A connection limit, and a password expiry if the owner uses one.
6. **Decide what data the role may see.** The application encrypts sensitive fields, but a developer running the app
   with the real keys sees decrypted values on screen. Two tiers:
   - **Tier 1 (recommended for development):** reference and content tables only. No customer data.
   - **Tier 2 (only with explicit owner approval and a stated purpose):** adds customer-related tables. Treat every
     screen and log as containing personal data.
7. TLS must be on for this role: add `hostssl` in `pg_hba.conf` (self-managed), or rely on `rds.force_ssl=1` (RDS).

### 6.3 SQL for the owner to review (do not run without approval)

Replace `<database>` and the password placeholder. Table names come from migrations 001 to 008; the staging schema
state is unknown, so check them first (see section 11, step 5).

```sql
-- Run as the database owner or master user, connected to <database>.
CREATE ROLE dk_readonly LOGIN PASSWORD '<generated, 24+ characters>'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 5;

GRANT CONNECT ON DATABASE "<database>" TO dk_readonly;
GRANT USAGE ON SCHEMA public TO dk_readonly;

-- Tier 1: reference and content tables only
GRANT SELECT ON TABLE
  products, lenders, rate_cards,
  page_documents, page_seo, blog_posts,
  seo_locations, seo_products, seo_landing_pages, seo_landing_faqs,
  seo_landing_internal_links, seo_landing_revisions,
  knex_migrations
TO dk_readonly;

-- Second layer. This can be overridden by the session, so it does not replace the missing write privileges above.
ALTER ROLE dk_readonly SET default_transaction_read_only = on;
```

Tier 2 would add `SELECT` on `applications`, `leads`, `lead_notes`, `callbacks`, `consents`, `grievances`,
`partner_applications`, `credit_score_requests`, `offer_snapshots` and `customers`. It must **not** include
`staff_users`, `staff_sessions`, `otp_challenges` or `audit_log` for a browsing role.

Do not use `GRANT SELECT ON ALL TABLES` or `ALTER DEFAULT PRIVILEGES ... GRANT SELECT`: both would silently include
customer, staff and OTP tables, now and for every future table.

### 6.4 What a read-only role breaks

Sign-in writes a staff session and lockout counters, public forms write rows, and OTP flows write challenges. With
Tier 1, the admin panel cannot work at all (no `staff_users`), and the public site pages that only read content work.
This is the intended trade for browsing. It has not been tested against the real application with that role.

### 6.5 Check with the role (after the owner creates it)

```powershell
$env:DEV_REMOTE_DB_HOST = '<exact staging database host>'
$env:DEV_REMOTE_DB_ACK = 'I_UNDERSTAND_THIS_WRITES_TO_STAGING'
pnpm --filter @dk/backend exec tsx --env-file-if-exists=.env src/database/check.ts --allow-remote-staging-db --readonly-db
```

This needs `DATABASE_URL` for the new role in the shell (not in `.env`). It runs only `select 1`.

## 7. Keys and secrets

| Check                                                                  | Result                                                 |
| ---------------------------------------------------------------------- | ------------------------------------------------------ |
| `apps/backend/.env` SHA-256 at start of step versus end of step        | Identical                                              |
| `DATA_ENCRYPTION_KEY`, `HASH_PEPPER`, `TOKEN_SECRET` present           | Yes, each decodes to 32 bytes, all three are different |
| `apps/backend/src/utils/crypto.ts` against HEAD                        | Unchanged                                              |
| Diff lines touching the key schema in `apps/backend/src/config/env.ts` | None                                                   |
| Source files under `apps/backend/src` changed during this step         | None                                                   |
| Key values printed or written to a file                                | No. The offline tests used generated fake keys only.   |

Whether these keys are the ones that encrypted the existing staging data is **not checked** (it would need to read
records). If they differ, existing encrypted fields cannot be decrypted.

## 8. Node.js >=22

| Place                                                    | Requirement                                                          |
| -------------------------------------------------------- | -------------------------------------------------------------------- |
| `package.json` `engines`                                 | `node >=22`                                                          |
| `.npmrc`                                                 | Not present, so pnpm only prints `Unsupported engine` and carries on |
| `.github/workflows/ci.yml`, `deploy.yml`                 | `node-version: 22`                                                   |
| `infra/docker/backend.Dockerfile`, `frontend.Dockerfile` | `node:22-bookworm-slim`                                              |
| `README.md`, `docs/deployment.md`                        | Node 22                                                              |
| This workstation                                         | v20.20.0 (unsupported)                                               |

Observed on Node 20.20.0: the tests run, but when one fails, Vitest 5.1.0 crashes while printing the failure
(`Map.groupBy is not a function`). A real failure would be reported as a reporter crash. This is a concrete reason to
move the workstation to Node 22.

To verify the requirement, a temporary Node 22.23.5 (downloaded from nodejs.org, outside the repository, removed
afterwards) ran the full regression in section 9.3. Nothing was installed on the machine.

## 9. Offline tests

No test connected to staging or production. The real-database checks used a throwaway local PostgreSQL 18 on
`127.0.0.1:55432` with a certificate from a throwaway CA. Both were deleted afterwards.

### 9.1 New test file: `apps/backend/tests/tls-readiness.test.ts` (12 tests, all pass)

A fake loopback server does the PostgreSQL TLS negotiation and records what the client sends. Certificates are
generated with openssl at run time into a temporary folder and deleted. The tests are skipped when openssl is not
installed. Each client runs in its own Node process so `NODE_EXTRA_CA_CERTS` takes effect.

| Test                                                                                           | Result |
| ---------------------------------------------------------------------------------------------- | ------ |
| `DATABASE_SSL=true` refuses a certificate from an untrusted CA and sends nothing to the server | PASS   |
| Same server is accepted when `NODE_EXTRA_CA_CERTS` points at its CA; connection is over TLS    | PASS   |
| A certificate from a different CA is refused even when another CA is trusted                   | PASS   |
| A trusted certificate for a different host name is refused (`ERR_TLS_CERT_ALTNAME_INVALID`)    | PASS   |
| The read-only startup option travels over the verified TLS connection                          | PASS   |
| Pooled connections through knex are verified (refused without the CA, working with it)         | PASS   |
| `DATABASE_SSL=false` sends no TLS request at all, even to a server that offers TLS             | PASS   |
| `sslmode=verify-full` in the URL keeps verification on (control)                               | PASS   |
| `sslmode=require` keeps verification on with this driver version                               | PASS   |
| `sslmode=no-verify` turns verification off although `DATABASE_SSL=true` (finding F2, recorded) | PASS   |
| `uselibpqcompat=true&sslmode=require` turns verification off (finding F2, recorded)            | PASS   |
| `sslmode=disable` turns TLS off although `DATABASE_SSL=true` (finding F2, recorded)            | PASS   |

The last three tests pass by recording today's behaviour. When F2 is fixed, they are the tests to change.

### 9.2 Real entry points against the throwaway TLS PostgreSQL

| Case                                                                    | Result                                                          |
| ----------------------------------------------------------------------- | --------------------------------------------------------------- |
| `db:check` entry point, `DATABASE_SSL=true`, no CA                      | Refused: `UNABLE_TO_VERIFY_LEAF_SIGNATURE` (and the F4 message) |
| Same, with `NODE_EXTRA_CA_CERTS` set in the shell                       | OK                                                              |
| Same, `DATABASE_SSL=false`                                              | OK (plain text, even though the server offers TLS)              |
| Same, with `--readonly-db`                                              | OK                                                              |
| Session facts with CA: `pg_stat_ssl`                                    | `ssl = true`, TLSv1.3                                           |
| Read-write session `default_transaction_read_only`                      | `off`; a `create table` succeeded (throwaway database only)     |
| Read-only session `default_transaction_read_only`                       | `on`; `create table` refused with code `25006`                  |
| `NODE_EXTRA_CA_CERTS` in an env file, in the shell, assigned at runtime | Fails, works, fails                                             |
| `?sslmode=no-verify` with `DATABASE_SSL=true`, no CA, real `db:check`   | OK. The guard does not catch it (F2).                           |

### 9.3 Regression on Node 22.23.5

| Check                                      | Result                                |
| ------------------------------------------ | ------------------------------------- |
| `pnpm exec prettier --check .`             | PASS                                  |
| `pnpm -r typecheck`                        | PASS                                  |
| `pnpm --filter @dk/frontend lint`          | PASS                                  |
| Shared tests                               | PASS, 15 of 15                        |
| Frontend tests                             | PASS, 9 of 9                          |
| Backend tests (8 files, with the new file) | PASS, 158 of 158                      |
| Existing database guard tests              | PASS, still refuse unsafe connections |

Build and E2E were not repeated: no application code changed in this step.

### 9.4 Not tested

- Whether the real staging server offers TLS, which CA signed it, which host name its certificate carries, and whether
  `rds.force_ssl` is on.
- Whether startup `options` are accepted by staging or by any proxy in front of it.
- The PM2 route on a real EC2 host (F5).
- The read-only role (it does not exist yet).
- Windows trust store behaviour: Node does not read it by default, and this was not changed.

### 9.5 Cleanup

PostgreSQL stopped and its data directory deleted. Generated certificates, the temporary Node 22 and its archive,
logs and hash file deleted. No listeners remain on ports 4150, 4151, 4100, 3100 or 55432. No `NODE_EXTRA_CA_CERTS`,
`DATABASE_*`, `TEST_DATABASE_URL` or `E2E_DATABASE_URL` variables remain. The workstation's own Node (v20.20.0) is
unchanged.

## 10. Recommended environment variables

Set these in the PowerShell session only, never in `.env`, and only after the owner has approved section 11.

| Variable              | Value                                                                                 | Purpose                                                       |
| --------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `NODE_EXTRA_CA_CERTS` | Full path to the provider's CA bundle (PEM), for example `C:\certs\<provider>-ca.pem` | Lets Node verify the server certificate. Set before starting. |
| `DATABASE_SSL`        | `true`                                                                                | TLS with certificate and host name verification               |
| `DATABASE_URL`        | Unchanged host, **no** `sslmode`, `sslrootcert` or `uselibpqcompat`                   | Avoids F2                                                     |
| `DEV_REMOTE_DB_HOST`  | Exact staging host                                                                    | Part of the existing three-part opt-in                        |
| `DEV_REMOTE_DB_ACK`   | `I_UNDERSTAND_THIS_WRITES_TO_STAGING`                                                 | Part of the existing three-part opt-in                        |
| `DEV_DB_READONLY`     | `1` (or use `dev:remote-staging:readonly`)                                            | Read-only sessions                                            |

A shell variable wins over `.env`: Node does not overwrite variables that already exist. So `DATABASE_SSL=true` can be
tried for one session without editing `.env`. Do not set `NODE_TLS_REJECT_UNAUTHORIZED`.

Production and Docker: the image already sets `NODE_EXTRA_CA_CERTS` to the RDS global bundle. For PM2, the variable has
to be added to the process environment (see step 9).

## 11. Steps that need owner approval

None of these were done.

1. **Confirm the provider** of the staging database, the exact host name to connect with, and who can supply the CA file.
2. **Obtain and verify the CA file** from the provider (for RDS, from AWS documentation), store it outside the
   repository, for example `C:\certs\<provider>-ca.pem`.
3. **Confirm the server side**: ask whoever runs staging whether TLS is enabled and, for RDS, whether `rds.force_ssl` is
   `1`. Do this through the provider console or the administrator, not by connecting from here.
4. **Allow a first TLS connectivity check** to staging, read-only, `select 1` only:

```powershell
$env:NODE_EXTRA_CA_CERTS = 'C:\certs\<provider>-ca.pem'
$env:DATABASE_SSL = 'true'
$env:DEV_REMOTE_DB_HOST = '<exact staging database host>'
$env:DEV_REMOTE_DB_ACK = 'I_UNDERSTAND_THIS_WRITES_TO_STAGING'
pnpm --filter @dk/backend exec tsx --env-file-if-exists=.env src/database/check.ts --allow-remote-staging-db --readonly-db
```

5. **Approve the read-only role**, choose Tier 1 or Tier 2, and have the administrator run the SQL in section 6.3
   after checking table names against the staging schema. Keep the master password out of `.env`.
6. **Approve code changes** (not made in this step):
   - Reject `sslmode`, `sslrootcert`, `sslcert`, `sslkey` and `uselibpqcompat` in `DATABASE_URL`, or strip them when
     `DATABASE_SSL=true` (F2).
   - Make `explainConnectionError` explain certificate errors (F4).
   - Optionally require `DATABASE_SSL=true` for a remote staging session unless a separate acknowledgement is set.
   - Optionally add `engine-strict=true` in `.npmrc`.
7. **Approve changing `DATABASE_SSL` or credentials** in `apps/backend/.env`, if the owner wants a permanent change.
   Prefer a shell variable for the first session.
8. **Approve deployment documentation changes** for F5 and F6, and decide whether to pin the RDS bundle checksum (F7).
   For PM2, `NODE_EXTRA_CA_CERTS` would have to be placed in the PM2 process environment (`ecosystem.config.cjs`
   `env`), not in `api.env`.
9. **Install Node 22** on this workstation.
10. **Confirm the encryption keys** in `.env` are the ones used by existing staging data.

## 12. Remaining blockers

| ID  | Blocker                                                                             | Needs                 |
| --- | ----------------------------------------------------------------------------------- | --------------------- |
| B1  | Hosting provider and certificate host name of staging are unconfirmed               | Owner                 |
| B2  | No CA file is available on this workstation                                         | Owner                 |
| B3  | Staging server TLS support is unknown                                               | Owner / administrator |
| B4  | No read-only database role exists. Read-only mode is a soft control until one does. | Owner / administrator |
| B5  | `sslmode` in `DATABASE_URL` can disable verification (F2)                           | Code change approval  |
| B6  | Workstation runs Node 20.20.0, repository requires 22                               | Owner                 |
| B7  | PM2 route lacks the RDS CA (F5), if that route is used for production               | Deployment owner      |
| B8  | Keys versus existing staging data not confirmed                                     | Owner                 |

## 13. Restrictions honoured

- `apps/backend/.env` not modified (hash verified). No credentials changed. No encryption key changed.
- Certificate verification was never disabled in application code. The `no-verify` and `disable` cases were run only
  as tests of existing behaviour against a throwaway local server.
- No connection to staging or production, no migrations, seeds, rollback or cleanup SQL, no reads or writes of
  database records there. The one `create table` that succeeded ran on the throwaway local database.
- The database guard was not changed or weakened.
- No commit, push, staging or deployment.
