# DeepFinserv - Step 2H: Enforce Secure PostgreSQL TLS

Date: 3 December 2026. Status: implemented and verified offline. Nothing was committed, pushed, staged or deployed.
Staging and production were never contacted. `apps/backend/.env`, database credentials and encryption keys are unchanged.

## 1. Summary

Step 2G found that a `sslmode` in `DATABASE_URL` could silently switch certificate verification off, that a remote
staging session could run without TLS, and that connection errors gave no useful TLS guidance. This step closes those
gaps.

| Requirement                                                          | Result                                                                                                                      |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Reject unsafe or conflicting URL parameters when `DATABASE_SSL=true` | Done. 11 parameters, in any letter case, in two places (config load and `buildConnection`). Names only in the message.      |
| Remote staging needs `DATABASE_SSL=true`                             | Done. Refused before any connection or banner.                                                                              |
| Never `rejectUnauthorized=false`                                     | Done. The driver only ever gets `{ rejectUnauthorized: true }` or `false` (no TLS). Tested.                                 |
| Never `NODE_TLS_REJECT_UNAUTHORIZED=0`                               | Done. Refused for remote staging and for any `DATABASE_SSL=true` run.                                                       |
| Keep the three-part opt-in and the write approval                    | Done. Unchanged and still tested.                                                                                           |
| Keep read-only mode                                                  | Done. Works over verified TLS (tested on a real throwaway PostgreSQL).                                                      |
| Improve `explainConnectionError`                                     | Done. Five requested codes plus expired certificate and a server without TLS. No remote host or port is printed.            |
| PM2 and deployment documentation                                     | Done. Provider-neutral. `NODE_EXTRA_CA_CERTS` is applied only if a CA file exists on the host. No CA downloaded or shipped. |
| Regression tests                                                     | 70 new unit tests and 6 new entry-point tests. Backend suite 233 of 233 (was 158).                                          |

## 2. Changed files

| File                                         | Change                                                                                                                                                                       |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/backend/src/config/db-guard.ts`        | New `UNSAFE_SSL_URL_PARAMS`, `findUnsafeSslUrlParams`, `assertNoConflictingSslParams`, `assertSecureDatabaseTls`; rewritten `explainConnectionError` and `isConnectionError` |
| `apps/backend/src/config/env.ts`             | Calls `assertSecureDatabaseTls` right after the workstation guard. Key schema untouched.                                                                                     |
| `apps/backend/src/config/db.ts`              | `buildConnection` refuses TLS URL parameters when TLS is on. Comment documents that no `ca` option is set on purpose.                                                        |
| `ecosystem.config.cjs`                       | `dk-api` gets `NODE_EXTRA_CA_CERTS` only when `/etc/dkfinance/db-ca.pem` (or `DK_DB_CA_FILE`) exists                                                                         |
| `infra/scripts/deploy.sh`                    | Exports `NODE_EXTRA_CA_CERTS` for the migrate step under the same condition                                                                                                  |
| `docs/deployment.md`                         | New "Database TLS and the CA file" section; removed the `sslmode=require` advice                                                                                             |
| `README.md`                                  | New "Remote database over TLS" section                                                                                                                                       |
| `apps/backend/.env.example`                  | Comment updated to say what is now refused                                                                                                                                   |
| `apps/backend/tests/tls-enforcement.test.ts` | New. 70 pure unit tests                                                                                                                                                      |
| `apps/backend/tests/tls-readiness.test.ts`   | The five "current behaviour" tests for finding F2 replaced by four tests that the URLs are refused before any connection                                                     |
| `apps/backend/tests/dev-guard.cli.test.ts`   | Six new real-entry-point tests. Four existing remote tests now set `DATABASE_SSL=true`, as a compliant remote run must                                                       |

Not changed: `apps/backend/.env`, credentials, keys, `utils/crypto.ts`, the Dockerfiles, `docker-compose.prod.yml`,
the guard rules in `assertWorkstationDatabaseSafety`, `assertWriteCommandAllowed` and the rollback guard.

## 3. Implementation

### 3.1 URL parameters (requirement 1)

With `DATABASE_SSL=true` the URL may not contain any of these (matched case-insensitively, by parameter name only):

`sslmode`, `sslrootcert`, `sslcert`, `sslkey`, `uselibpqcompat`, and also `ssl`, `sslnegotiation`, `sslca`, `sslcrl`,
`sslpassword`, `sslcompression`.

I added the last six after checking the installed driver: `ssl=no-verify` disables verification, `ssl=0` disables TLS,
and `sslnegotiation=direct` changes how TLS starts, while `sslca`, `sslcrl`, `sslpassword` and `sslcompression` do
nothing in this driver but would mislead a reader into thinking a CA had been configured.

The check runs twice. `assertSecureDatabaseTls` runs while configuration loads, so every entry point (API, CLI, tests,
`db:check`) stops early. `buildConnection` repeats it as a second layer. Disabling the first layer made the unsafe-URL
tests still pass through the second, which is the intended defence in depth.

The error names the parameter and explains the fix. Example (no value, no URL, no host):

> Database TLS (DATABASE_SSL=true): the database URL may not use the TLS query parameter(s) sslmode. The driver would
> let them override certificate verification. Remove them from DATABASE_URL: DATABASE_SSL=true already verifies the
> certificate and the host name, and the trusted CA comes from NODE_EXTRA_CA_CERTS (set in the shell before Node starts).

With `DATABASE_SSL=false` (local databases, the Docker `db` service) nothing changes.

### 3.2 Remote staging TLS (requirement 2)

`assertSecureDatabaseTls(cfg, guard, argv, procEnv)`:

1. A remote staging run without `DATABASE_SSL=true` is refused, even with the complete three-part opt-in, in read-only
   mode too. This runs before the banner and before any connection, so the banner can no longer say "TLS: OFF" for a
   remote database.
2. `NODE_TLS_REJECT_UNAUTHORIZED=0` is refused for a remote staging run and whenever `DATABASE_SSL=true`. It turns
   verification off for every TLS connection in the process, so it would defeat the setting silently.
3. TLS URL parameters are refused when `DATABASE_SSL=true` (section 3.1).
4. In a read-only run the URL may not carry `options`. Found while checking this step: the driver lets `options` in the
   URL **replace** the `-c default_transaction_read_only=on` that Step 2F sends, which would have switched read-only
   mode off silently. Verified against the installed driver. Now refused with a secret-free message.

`rejectUnauthorized` stays `true` in `buildConnection`. A test asserts that no connection produced by it contains
`rejectUnauthorized:false` or a `ca` option.

### 3.3 Connection errors (requirement 3)

For a database on this machine the messages are as before (local addresses are not sensitive). For any other host, no
host, port, user or password is printed.

| Code                                                                                                                                     | Guidance                                                                                                                                                 |
| ---------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `UNABLE_TO_VERIFY_LEAF_SIGNATURE`, `SELF_SIGNED_CERT_IN_CHAIN` (also `DEPTH_ZERO_SELF_SIGNED_CERT`, `UNABLE_TO_GET_ISSUER_CERT_LOCALLY`) | The CA is not trusted. Get the provider's CA file, set `NODE_EXTRA_CA_CERTS` in the shell before Node starts (not `.env`). Do not turn verification off. |
| `ERR_TLS_CERT_ALTNAME_INVALID`                                                                                                           | The certificate does not list the host name used. Use the exact name on the certificate, not an IP or alias.                                             |
| `CERT_HAS_EXPIRED`, `CERT_NOT_YET_VALID`                                                                                                 | Check the computer clock, then ask the administrator to renew.                                                                                           |
| Server without TLS (no error code, matched by driver text)                                                                               | `DATABASE_SSL=true` needs TLS on the server. Ask the administrator. Do not switch `DATABASE_SSL` off for a shared database.                              |
| `ECONNREFUSED`                                                                                                                           | Check the port, that the database is running, firewall or security group, VPN or IP allow-list.                                                          |
| `ETIMEDOUT`                                                                                                                              | Check the network or VPN, host and port, firewall or security group.                                                                                     |
| `ENOTFOUND`, `3D000`, `28P01`, `28000`, anything else                                                                                    | Remote versions name neither host nor port.                                                                                                              |

`isConnectionError` now includes the TLS codes, so `migrate` and `staff:create` print the explanation too.

### 3.4 PM2 deployment (requirement 4)

Review result: `ecosystem.config.cjs` set only `NODE_ENV` and `PORT`, and `api.env` is loaded through
`node_args: --env-file`, which runs after Node has read its CA settings. So with `DATABASE_SSL=true` and a provider CA
that Node does not trust, the PM2 API would fail certificate verification (finding F5 of Step 2G, not tested on a real
host).

Changes, all inert when the CA file does not exist:

- `ecosystem.config.cjs` adds `NODE_EXTRA_CA_CERTS` to the `dk-api` process environment when
  `/etc/dkfinance/db-ca.pem` exists (override with `DK_DB_CA_FILE`).
- `infra/scripts/deploy.sh` exports it before the migrate step, which runs plain `node` outside PM2.
- `docs/deployment.md` explains why it cannot come from `api.env` or SSM, how to put the file on the host, how to check
  it, and states that it has not been run on a real host.

Provider neutrality: the document tells the owner to get the CA from whoever runs the database and to confirm the
provider first. RDS is mentioned only as one example. No CA file was downloaded or added to the repository. The Docker
image is unchanged (it already sets the variable for its own configuration).

The `sslmode=require` advice in `docs/deployment.md` step 5 is removed because the API now refuses it.

## 4. Tests

All tests used mocked configurations, fake servers or a throwaway local PostgreSQL 18 on `127.0.0.1:55432` with a
throwaway CA. Staging was never contacted. Node 22.23.5 (temporary, outside the repository, removed afterwards) was
used because the repository requires Node 22 and the workstation has Node 20.20.0.

### 4.1 New and changed automated tests

| Requested check                                               | Where                                                                                                                                                                                                               | Result |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Regression tests for all unsafe SSL URL parameters            | `tls-enforcement.test.ts` (15 parameter cases, each checked in detection, message, `buildConnection` and `assertSecureDatabaseTls`; plus case, harmless parameters, password text that only looks like a parameter) | PASS   |
| Remote staging refuses TLS-disabled connections               | `tls-enforcement.test.ts` and `dev-guard.cli.test.ts` (real `db:check`, `migrate` and `staff:create` entry points with a fake host, with and without `--readonly-db`)                                               | PASS   |
| Invalid certificates are rejected                             | `tls-readiness.test.ts` (untrusted CA, different CA while another is trusted)                                                                                                                                       | PASS   |
| Wrong hostname certificates are rejected                      | `tls-readiness.test.ts` (`ERR_TLS_CERT_ALTNAME_INVALID`)                                                                                                                                                            | PASS   |
| Valid trusted CA certificates work                            | `tls-readiness.test.ts` (single client and knex pool, `NODE_EXTRA_CA_CERTS` in the child process)                                                                                                                   | PASS   |
| Read-only mode keeps working                                  | `tls-readiness.test.ts` (option sent over verified TLS), `readonly-options.test.ts`, `remote-dev-safety.test.ts`                                                                                                    | PASS   |
| `NODE_TLS_REJECT_UNAUTHORIZED=0` refused                      | `tls-enforcement.test.ts`, `dev-guard.cli.test.ts`                                                                                                                                                                  | PASS   |
| Messages secret-free and host-free                            | `tls-enforcement.test.ts` for every error code on a remote target                                                                                                                                                   | PASS   |
| Existing opt-in and write approval not weakened               | `tls-enforcement.test.ts`, existing `db-guard`, `remote-dev-safety` and `dev-guard.cli` tests                                                                                                                       | PASS   |
| Local development and Docker (`DATABASE_SSL=false`) unchanged | `tls-enforcement.test.ts`, `dev-guard.cli.test.ts`                                                                                                                                                                  | PASS   |
| Existing local database tests                                 | Whole backend suite                                                                                                                                                                                                 | PASS   |
| Keys unchanged                                                | See section 4.3                                                                                                                                                                                                     | PASS   |

A mutation check confirmed the tests are effective: with the `assertSecureDatabaseTls` call removed from `env.ts`,
three new CLI tests failed (TLS-disabled, read-only and `NODE_TLS_REJECT_UNAUTHORIZED=0`). The call was restored
and the file re-verified.

Four existing CLI tests that use a complete remote opt-in (banner, rollback refusal, migrate/seed and staff write
approval) now set `DATABASE_SSL=true`. They test other rules, and a remote run without TLS is now refused earlier. The
test that printed `TLS: OFF` for a remote database now asserts `TLS: ON`, because that state can no longer occur.

### 4.2 Manual checks against the throwaway TLS PostgreSQL

| Case (real `db:check` entry point unless stated)                          | Result                                                                                             |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `DATABASE_SSL=true`, no CA                                                | Refused with the new "CA is not trusted ... NODE_EXTRA_CA_CERTS ... BEFORE starting Node" guidance |
| `DATABASE_SSL=true`, CA in the shell                                      | OK                                                                                                 |
| `DATABASE_SSL=true`, CA, `--readonly-db`                                  | OK. `pg_stat_ssl`: TLS 1.3, `default_transaction_read_only = on`, `create table` refused (`25006`) |
| `DATABASE_SSL=true` with `?sslmode=no-verify` in the URL                  | Refused at configuration load, nothing connected                                                   |
| `DATABASE_SSL=true` with `NODE_TLS_REJECT_UNAUTHORIZED=0`                 | Refused at configuration load                                                                      |
| `--readonly-db` with `?options=...default_transaction_read_only=off`      | Refused at configuration load                                                                      |
| `DATABASE_SSL=false`, local database                                      | OK (unchanged)                                                                                     |
| `ecosystem.config.cjs` with and without a CA file                         | Without: environment unchanged. With: only `dk-api` gets `NODE_EXTRA_CA_CERTS`.                    |
| `deploy.sh` syntax (`bash -n`) and the CA snippet with and without a file | OK                                                                                                 |

### 4.3 Regression (Node 22.23.5)

| Check                                                        | Result                                                                                 |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| `pnpm exec prettier --check .`                               | PASS                                                                                   |
| `pnpm -r typecheck`                                          | PASS                                                                                   |
| `pnpm --filter @dk/frontend lint`                            | PASS                                                                                   |
| Shared tests                                                 | PASS, 15 of 15                                                                         |
| Frontend tests                                               | PASS, 9 of 9                                                                           |
| Backend tests (9 files)                                      | PASS, 233 of 233                                                                       |
| `pnpm -r build`                                              | PASS                                                                                   |
| `pnpm e2e` (own ports, throwaway `dk_e2e`), four runs        | **First run: 1 failed, 11 passed, 2 skipped. Three later runs: 12 passed, 2 skipped.** |
| `apps/backend/.env` SHA-256 before and after                 | Identical                                                                              |
| `utils/crypto.ts` against HEAD; key schema lines in `env.ts` | Unchanged; 0 changed lines                                                             |
| `DATA_ENCRYPTION_KEY`, `HASH_PEPPER`, `TOKEN_SECRET`         | Present, 32 bytes each, all different. Values never printed.                           |

The one E2E failure was on the first run right after a full build. I did not capture its detail before rerunning. The
E2E stack uses `DATABASE_SSL=false` and a local database, which these changes do not touch, and the next three runs
passed, so I believe it was a cold-start timing failure. That is a belief, not a finding: it should be watched in CI.

### 4.4 Cleanup

PostgreSQL stopped and its data directory deleted. Generated certificates, the temporary Node 22 and its archive, test
logs and hash file deleted. No listeners remain on ports 4150, 4151, 4100, 3100 or 55432. No
`NODE_EXTRA_CA_CERTS`, `DATABASE_*`, `E2E_*`, `TEST_DATABASE_URL` or `NODE_TLS_REJECT_UNAUTHORIZED` variables remain.
`apps/frontend/next-env.d.ts` is restored. The workstation Node is still v20.20.0.

## 5. Security findings

| ID  | Finding                                                                                                                                | Status                                                                                                                                                       |
| --- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| F2  | TLS parameters in `DATABASE_URL` could override `DATABASE_SSL=true` (Step 2G)                                                          | **Fixed** and tested                                                                                                                                         |
| F1  | Staging connection unencrypted                                                                                                         | **Enforced against** for remote staging runs. The current `.env` still has `DATABASE_SSL=false`, so a remote run is now refused until the owner enables TLS. |
| F4  | Unhelpful certificate error message                                                                                                    | **Fixed**                                                                                                                                                    |
| F3  | `NODE_EXTRA_CA_CERTS` cannot come from `.env`                                                                                          | Documented in README, `.env.example`, deployment doc, and in the error message                                                                               |
| F5  | PM2 route did not supply a CA                                                                                                          | Fixed in config when a CA file is present. **Not run on a real host.**                                                                                       |
| F6  | `docs/deployment.md` recommended `sslmode=require`                                                                                     | **Fixed**, and now refused by the API                                                                                                                        |
| N1  | New: `options` in `DATABASE_URL` replaced the read-only startup option, which would have turned read-only mode off without any message | **Fixed** (refused in read-only runs)                                                                                                                        |
| N2  | New: `NODE_TLS_REJECT_UNAUTHORIZED=0` would have disabled verification for the database silently                                       | **Fixed** (refused when `DATABASE_SSL=true` or remote staging)                                                                                               |
| F7  | The Docker image fetches the RDS CA bundle without a checksum                                                                          | Open. Unchanged, out of scope.                                                                                                                               |
| F8  | A custom alias for an endpoint fails host-name verification                                                                            | Now explained in the error message                                                                                                                           |

## 6. Behaviour changes and compatibility

- **Remote staging with the current `.env` is blocked.** `pnpm --filter @dk/backend dev:remote-staging` (and the
  read-only variant) now refuses until `DATABASE_SSL=true` and `NODE_EXTRA_CA_CERTS` are set in the shell. This is the
  intended outcome. `.env` was not touched.
- **A deployed server whose `DATABASE_URL` still has `sslmode=...` and `DATABASE_SSL=true` will refuse to start** on
  its next restart. The earlier deployment document recommended exactly that for the PM2 route. Check the SSM value
  `/dkfinance/prod/api/DATABASE_URL` and remove the parameter before the next deploy. The Docker configuration in this
  repository has no such parameter, and `docker-compose.prod.yml` passes `DATABASE_SSL` through unchanged.
- A deployed server with `NODE_TLS_REJECT_UNAUTHORIZED=0` and `DATABASE_SSL=true` will also refuse to start. None is
  set in the repository.
- Local development, the test suite, E2E and the Docker `db` service (`DATABASE_SSL=false`) are unchanged.
- Messages for non-local database errors no longer contain host or port.

## 7. Remaining blockers

| ID  | Blocker                                                                                                     | Needs                 |
| --- | ----------------------------------------------------------------------------------------------------------- | --------------------- |
| B1  | Hosting provider of staging and the host name on its certificate are unconfirmed                            | Owner                 |
| B2  | No CA file on this workstation. Remote staging cannot start until one is trusted via `NODE_EXTRA_CA_CERTS`. | Owner                 |
| B3  | Whether the staging server offers TLS is unknown. If it does not, remote staging stays blocked by design.   | Owner / administrator |
| B4  | No read-only database role. The session-level read-only option is still a soft control.                     | Owner / administrator |
| B5  | PM2 CA handling untested on a real host. Production `DATABASE_URL` in SSM may still contain `sslmode`.      | Deployment owner      |
| B6  | Workstation runs Node 20.20.0; the repository requires 22                                                   | Owner                 |
| B7  | The one unexplained E2E failure on a first run                                                              | Watch in CI           |
| B8  | Encryption keys versus existing staging data not confirmed                                                  | Owner                 |
| B9  | All work from every step is uncommitted                                                                     | Owner                 |

## 8. Recommendations

1. Confirm the provider and host name (B1), obtain the CA from the provider and confirm it against their documentation.
2. Ask the administrator whether the staging server offers TLS (B3), without connecting from this repository.
3. Before the next production or staging deploy, check `/dkfinance/prod/api/DATABASE_URL` for `sslmode` and similar
   parameters and remove them.
4. Test the PM2 CA handling on staging first: copy the CA to `/etc/dkfinance/db-ca.pem`, redeploy, check
   `pm2 env <id>` and the health endpoint.
5. Create a dedicated read-only role with the Tier 1 privileges in the Step 2G report (B4).
6. Install Node 22 on the workstation and consider `engine-strict=true` in `.npmrc`.
7. Run E2E in CI a few times to see whether the first-run failure repeats.
8. Optional: pin a checksum for the CA bundle in the Docker image (F7).

## 9. Commands for a future authorised session

Written for PowerShell. **Not run against staging.** Set variables in the shell only, never in `.env`.

```powershell
$env:NODE_EXTRA_CA_CERTS = 'C:\certs\<provider>-ca.pem'   # confirmed provider CA, set BEFORE starting
$env:DATABASE_SSL = 'true'
$env:DEV_REMOTE_DB_HOST = '<exact staging database host>'
$env:DEV_REMOTE_DB_ACK = 'I_UNDERSTAND_THIS_WRITES_TO_STAGING'
pnpm --filter @dk/backend exec tsx --env-file-if-exists=.env src/database/check.ts --allow-remote-staging-db --readonly-db
pnpm --filter @dk/backend dev:remote-staging:readonly
```

Clean up afterwards:

```powershell
Remove-Item Env:NODE_EXTRA_CA_CERTS, Env:DATABASE_SSL, Env:DEV_REMOTE_DB_HOST, Env:DEV_REMOTE_DB_ACK -ErrorAction SilentlyContinue
```

Write commands (`migrate`, `seed`, `staff:create`) additionally need the separate approval described in the Step 2F
report and an explicit decision from the owner.

## 10. Restrictions honoured

- `apps/backend/.env` not modified (hash verified). No credentials changed. No encryption key changed.
- No connection to staging or production. No migration, seed, rollback or cleanup SQL, and no database records read or
  changed there. The throwaway local database was used for tests only.
- Certificate verification is never disabled in code. The only `rejectUnauthorized` value produced is `true`.
- No existing guard was weakened. The workstation guard, opt-in, write approval and rollback guard are unchanged, and
  their tests pass.
- No CA certificate was downloaded or installed, and the provider is not assumed to be RDS.
- No commit, push, staging or deployment.
