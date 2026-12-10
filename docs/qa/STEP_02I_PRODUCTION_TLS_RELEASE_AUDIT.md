# DeepFinserv - Step 2I: Production TLS Compatibility and Release Readiness Audit

Date: 3 December 2026. Type: read-only audit after Step 2H. The only change made is this report.

## 1. Scope and method

Everything here comes from reading files in the repository and from read-only `git` and search commands. Nothing was
built, started, tested or executed against a database. No AWS service, SSM parameter, credential, staging or
production system was contacted. For `.env` files I read key names only and never printed a value.

Labels used throughout:

- **Verified**: I read it in a file in this repository, or observed it directly on this workstation.
- **Assumption**: it depends on something outside the repository (the real PM2 host, AWS SSM values, GitHub settings,
  the staging or production provider). I could not check it, by instruction.

## 2. Files inspected

| Area                | Files                                                                                                                                                             |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PM2 and host        | `ecosystem.config.cjs`, `infra/scripts/deploy.sh`, `infra/scripts/fetch-env.sh`                                                                                   |
| Docker              | `infra/docker/backend.Dockerfile`, `infra/docker/frontend.Dockerfile`, `docker-compose.prod.yml`, `docker-compose.yml`, `.dockerignore`                           |
| CI and release      | `.github/workflows/ci.yml`, `.github/workflows/deploy.yml`                                                                                                        |
| Documentation       | `docs/deployment.md`, `docs/deployment-docker.md`, `README.md`, `.env.example`. `docs/database.md` and `docs/security.md` were searched for TLS text only (none). |
| Application code    | `apps/backend/src/config/db-guard.ts`, `db.ts`, `env.ts`, `apps/backend/src/server.ts`, `app.ts`, `database/cli.ts`, `apps/backend/scripts/e2e-stack.ts`          |
| Packages and config | `package.json`, `apps/backend/package.json`, `apps/frontend/package.json`, `pnpm-workspace.yaml`, `apps/frontend/playwright.config.ts`, `.gitignore`              |
| Env files           | Key names only: `.env.example`, `apps/backend/.env`, `apps/backend/.env.example`, `apps/frontend/.env.example`, `apps/frontend/.env.local`                        |
| Git                 | `git log`, `git status`, `git diff` and `git show HEAD:` for deployment files                                                                                     |
| Earlier reports     | `docs/qa/STEP_02F_*`, `STEP_02G_*`, `STEP_02H_*` (for claims to check against the code)                                                                           |

Not inspected: AWS SSM, the EC2 host, GitHub repository and environment settings, the staging and production databases.

## 3. Summary

| Question                                                   | Answer                                                                                                                                                                                                                                                                                                                |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Does any deployment file disable certificate verification? | **No.** (Verified. No `rejectUnauthorized: false`, `NODE_TLS_REJECT_UNAUTHORIZED`, `sslmode` or other TLS parameter in any deployment file. See section 5.)                                                                                                                                                           |
| Do PM2 and Docker supply `NODE_EXTRA_CA_CERTS`?            | **Docker: yes, always, but only the Amazon RDS bundle.** **PM2: yes, if `/etc/dkfinance/db-ca.pem` exists.** Both read correctly from the files. PM2 behaviour on a real host is an assumption.                                                                                                                       |
| Could production fail at startup because of Step 2H?       | **Yes, in one likely case.** If the real production `DATABASE_URL` still contains `sslmode=require`, which the committed documentation told the owner to use, the next release is refused. On PM2 that aborts the deploy safely before cutover. On Docker it makes the API container crash-loop and the site go down. |
| Is the repository release-ready?                           | **No.** Work is uncommitted, the deploy workflow is not gated by CI, and the production database URL and PM2 CA handling are unverified.                                                                                                                                                                              |
| Node.js 22 everywhere?                                     | Yes in CI, Docker, deploy and docs. **Not on this workstation (v20.20.0), and nothing enforces the requirement locally.**                                                                                                                                                                                             |

## 4. Findings

Severity: **High** can cause an outage, a bad release or a security gap. **Medium** should be fixed before release.
**Low** is hygiene. **Info** is a note.

| ID   | Severity | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Status                                             | Location                                                                                                               |
| ---- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| I-1  | High     | The committed `docs/deployment.md` told the owner to store the production `DATABASE_URL` "with `sslmode=require`" (`git show HEAD:docs/deployment.md`, step 5). The API now refuses any TLS parameter when `DATABASE_SSL=true`. If the SSM value was created from that guidance, the next release fails.                                                                                                                                                                                        | Docs: verified. SSM value: **assumption**          | `docs/deployment.md:20-21` (now corrected); `db-guard.ts:40-52,340`; `env.ts:52`                                       |
| I-2  | High     | The Deploy workflow is not gated by CI. It runs on a `v*` tag or manual dispatch, installs, builds and ships. It has no `needs`, no `workflow_run`, and no prettier, typecheck, lint, unit test or E2E step (a search for them returns 0 matches). The only control is the `production` environment, whose reviewers are described as something to add ("add required reviewers on this environment in GitHub").                                                                                | Verified. Reviewer setting: **assumption**         | `.github/workflows/deploy.yml:3-5,15,39`                                                                               |
| I-3  | High     | None of the work from Steps 2A to 2H is committed. HEAD is `afab9d3`; `git status` shows 126 modified or untracked entries. A tag built today deploys HEAD without the guards, tests, CI changes, SEO migrations 006 to 008 or any Step 2 fix. Many new files are untracked (for example `db-guard.ts`, `check.ts`, migrations 006 to 008, `apps/backend/scripts/`) and would be missed by a plain `git commit -a`.                                                                             | Verified                                           | `git status --porcelain`; `apps/backend/src/config/db-guard.ts` (untracked)                                            |
| I-4  | Medium   | The Docker route can only trust the Amazon RDS bundle. The Dockerfile downloads it with `ADD <url>` and no checksum, and sets `NODE_EXTRA_CA_CERTS` as an image `ENV`. The compose file has no variable or mount for a different CA. If the production or staging provider is not RDS, `DATABASE_SSL=true` fails verification until the image is rebuilt. The build also depends on one network fetch of a mutable file.                                                                        | Verified                                           | `infra/docker/backend.Dockerfile:21-24`; `docker-compose.prod.yml:36-51`; `docs/deployment-docker.md:109`              |
| I-5  | Medium   | PM2 CA handling is correct on paper but untested. It relies on `fs.existsSync` at the moment PM2 reads the file, on `pm2 startOrReload --update-env` applying the new environment to a running cluster, and on the file being readable by the `dkfinance` user. A deployed API does **not** check the database at startup (that check is workstation-only), so a missing or unreadable CA shows up only as HTTP 503 from the health route.                                                      | Code: verified. PM2 behaviour: **assumption**      | `ecosystem.config.cjs:16,24-29`; `deploy.sh:11-14,21`; `server.ts:14-24`; `app.ts:29-37`                               |
| I-6  | Medium   | After a bad PM2 cutover there is no automatic rollback. `deploy.sh` switches the `current` link (line 19) and reloads PM2 (line 21) before the health loop (lines 24-28). If health fails the script exits 1 with the new release live. The migration step (line 17) would usually fail first on a TLS problem, but it runs with the CA exported by the script, while PM2 gets it from `ecosystem.config.cjs`, so the two can disagree.                                                         | Verified (code)                                    | `infra/scripts/deploy.sh:17-28`                                                                                        |
| I-7  | Medium   | With Docker, a TLS misconfiguration is a full outage, not a failed deploy. `web` and `nginx` wait for `api` to be healthy, and the image health check calls the route that runs `select 1`. A TLS parameter in `DATABASE_URL` stops the API at configuration load, so it crash-loops under `restart: unless-stopped`. The documented update order runs `migrate` first (`deployment-docker.md:215-216`), which would show the error before `up -d`, but only if the operator follows the order. | Verified (code)                                    | `docker-compose.prod.yml:39-40,52-53,82-83,100-102`; `backend.Dockerfile:27`; `app.ts:29-37`                           |
| I-8  | Medium   | Manual commands on the PM2 host in the documentation do not tell the operator to provide the CA. `node --env-file=/etc/dkfinance/api.env dist/database/cli.js seed` and `create-staff.js` run as plain `node`, so with a provider CA they fail verification unless `NODE_EXTRA_CA_CERTS` is exported first. The same paragraph is also malformed: step "7." is merged into the previous sentence.                                                                                               | Verified                                           | `docs/deployment.md:77-78`                                                                                             |
| I-9  | Medium   | The Step 2F report says the three `*:prod` scripts "now append `--local-dev`" (report lines 32 and 79). They do not: only `start` carries `--local-dev`. The protection works because `isWorkstationRun` also checks `npm_lifecycle_event` ending in `:prod`, which Step 2F tests cover. The behaviour is correct; the report text is wrong. Running `pnpm exec node dist/...` or plain `node` on a workstation still bypasses it, as documented.                                               | Verified                                           | `apps/backend/package.json:12,22-24`; `db-guard.ts:187-191`; `STEP_02F_*.md:32,79`                                     |
| I-10 | Medium   | The next release applies new migrations. `deploy.sh` runs `migrate`, and migrations 006, 007 and 008 are new and untracked. Production schema state, data size and a pre-release snapshot are not recorded anywhere in the repository. Rollback is forward-only by design.                                                                                                                                                                                                                      | Verified (files). Production state: **assumption** | `infra/scripts/deploy.sh:17`; `apps/backend/src/database/migrations/006-008`                                           |
| I-11 | Medium   | CI gaps. (a) No dependency audit. (b) Backend `lint` is `tsc --noEmit`, the same as typecheck. (c) The E2E suite is one spec, 6 tests on desktop and mobile (12 runs): apply, credit score and callback. No admin sign-in E2E. (d) CI never uses a TLS-enabled database; TLS is covered only by fake-server tests. (e) Those TLS tests are skipped silently if `openssl` is missing (`describe.skip`). The GitHub runner image is expected to have it, which I could not confirm.               | Verified, except (e) runner image: **assumption**  | `ci.yml:25-38`; `apps/backend/package.json:14`; `apps/frontend/e2e/apply.spec.ts`; `tests/tls-readiness.test.ts:24-38` |
| I-12 | Medium   | Node 22 is required but not enforced locally. No `.nvmrc`, `.node-version` or `.npmrc` exists, so `engines` only produces a warning. This workstation runs v20.20.0. In Step 2G, Vitest 5 on Node 20 crashed while printing a failing test.                                                                                                                                                                                                                                                     | Verified                                           | `package.json:5-7`; `node -v` = v20.20.0; `.nvmrc`, `.node-version`, `.npmrc` absent                                   |
| I-13 | Medium   | The workstation `.env` for staging has `DATABASE_SSL=false`. Since Step 2H, remote staging development is refused until the owner turns TLS on and trusts a CA. This is the intended outcome but it blocks that workflow.                                                                                                                                                                                                                                                                       | Verified (key and value read)                      | `apps/backend/.env` (`DATABASE_SSL=false`, no query string on the URL)                                                 |
| I-14 | Low      | `docs/deployment-docker.md` uses `sslmode=require` for `psql` and, at line 250, appends `?sslmode=require` to `<DATABASE_URL>`. The API never reads these, but a reader could paste the line into `.env`, and libpq `require` encrypts without verifying the CA.                                                                                                                                                                                                                                | Verified                                           | `docs/deployment-docker.md:99,250`                                                                                     |
| I-15 | Low      | `.env.example` presents RDS as the default: sample RDS URL, `DATABASE_SSL=true`, and "Amazon's CA bundle is built into the image". Staging and production providers are not confirmed.                                                                                                                                                                                                                                                                                                          | Verified                                           | `.env.example:24-29`                                                                                                   |
| I-16 | Low      | Reproducibility. `node:22-bookworm-slim` is a floating tag and the GitHub Actions use `@v4` tags, not pinned commits. `node-version: 22` takes the newest 22.x on each run. There is no Dependabot or CODEOWNERS file.                                                                                                                                                                                                                                                                          | Verified                                           | `backend.Dockerfile:2,17`; `frontend.Dockerfile:2,36`; `ci.yml:21-23`; `.github/`                                      |
| I-17 | Low      | One E2E run in Step 2H had a single failure and the next three runs passed. The cause was not captured. CI retries once.                                                                                                                                                                                                                                                                                                                                                                        | Carried from 2H                                    | `apps/frontend/playwright.config.ts:18`                                                                                |
| I-18 | Info     | Step 2H only inspects URL parameter **names** and `NODE_TLS_REJECT_UNAUTHORIZED` equal to `0`. `PGSSL*` variables have no effect because the connection always sets `ssl` explicitly (read from the driver source in Step 2G). A `PGOPTIONS` value in a server environment would still be passed to PostgreSQL; it is not a TLS setting.                                                                                                                                                        | Carried from 2G                                    | `db-guard.ts:333,340`                                                                                                  |
| I-19 | Info     | Good: `.env` files are ignored by Git (`.gitignore:5-6`) and excluded from Docker images (`.dockerignore:16-22`). `apps/backend/.env` is untracked. No `.env` file in the repository contains a key named `NODE_TLS_REJECT_UNAUTHORIZED`, `NODE_EXTRA_CA_CERTS`, `PGSSL*`, `PGOPTIONS` or `DEV_*`.                                                                                                                                                                                              | Verified                                           | `.gitignore:5-6`; `.dockerignore:16-22`                                                                                |

## 5. Production database configuration versus Step 2H

### 5.1 Search for conflicting settings

Searched the whole repository (excluding `node_modules`, build output, test files, `docs/qa` and `apps/backend/.env`
values) for each setting, then checked the deployment files separately.

| Setting                                              | In deployment files (PM2, Docker, workflows, scripts)                              | Elsewhere                                                                                                                                                         | Conflict with Step 2H?                                                                     |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `sslmode`                                            | None                                                                               | `docs/deployment-docker.md:99,250` (psql only). Committed `docs/deployment.md` step 5 (fixed in the working tree).                                                | **Potential**, only through the real SSM or `.env` value (I-1). Not through any file here. |
| `sslrootcert`, `sslcert`, `sslkey`, `uselibpqcompat` | None                                                                               | None (only in guard code, README and `.env.example` text)                                                                                                         | None found                                                                                 |
| `ssl` (as a URL parameter)                           | None                                                                               | None                                                                                                                                                              | None found                                                                                 |
| `options` (URL parameter)                            | None                                                                               | None. Only enforced in read-only runs, and no deployment file requests read-only (no `--readonly-db`, `DEV_DB_READONLY` or `DEV_REMOTE_*` in any deployment file) | None found                                                                                 |
| `NODE_TLS_REJECT_UNAUTHORIZED`                       | None                                                                               | None                                                                                                                                                              | None found. The real PM2 `api.env` or Docker `.env` is unknown.                            |
| `rejectUnauthorized`                                 | None                                                                               | Only `db.ts:23`, set to `true`                                                                                                                                    | None                                                                                       |
| `DATABASE_SSL`                                       | `docker-compose.prod.yml:40` (default `false`, passes the `.env` value)            | `.env.example:29,34`, `docs/deployment-docker.md:106,113`, `docs/deployment.md:22`                                                                                | None. `false` keeps the previous behaviour; `true` is subject to the new checks.           |
| `NODE_EXTRA_CA_CERTS`                                | `backend.Dockerfile:24` (RDS bundle), `ecosystem.config.cjs:16,29`, `deploy.sh:14` | Documentation                                                                                                                                                     | None. This is the intended supply path.                                                    |

### 5.2 Could production fail at startup?

| Scenario                                                                                                 | Route  | What happens                                                                                                                                                                                                  | Basis                                                   |
| -------------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Production `DATABASE_URL` still has `sslmode=...` (or another listed parameter) with `DATABASE_SSL=true` | PM2    | The migrate step (`deploy.sh:17`) loads configuration, throws, and `set -e` stops the script before the symlink switch (`:19`). The old release keeps running. **Safe failure, deploy blocked.**              | Verified (code); trigger is an assumption               |
| Same                                                                                                     | Docker | `api` stops at configuration load and crash-loops. `web` and `nginx` depend on it being healthy. **Site outage** unless `migrate` was run first and its failure was acted on.                                 | Verified (code); trigger is an assumption               |
| `DATABASE_SSL=true`, provider CA missing or not trusted                                                  | PM2    | Migrate fails with the new TLS explanation if the CA is also missing there. If migrate succeeds but PM2 lacks the CA, the API starts and returns 503 on health; the deploy exits 1 after cutover (I-6).       | Verified (code); host behaviour is an assumption        |
| Same                                                                                                     | Docker | RDS: works (bundle in image). Non-RDS provider: fails verification, the API is unhealthy, site down.                                                                                                          | Verified (code)                                         |
| `NODE_TLS_REJECT_UNAUTHORIZED=0` present in the server environment                                       | Both   | Refused at configuration load when `DATABASE_SSL=true`. None is set in any repository file.                                                                                                                   | Verified (code); real environment unknown               |
| `DATABASE_SSL=false` (the Docker `db` service)                                                           | Docker | Unaffected. Hostname `db`, no TLS checks, and `node dist/...` is not a workstation run.                                                                                                                       | Verified (code, plus Step 2H tests)                     |
| `migrate` in `deploy.sh` runs with `NODE_ENV` unset (not in the documented SSM list)                     | PM2    | Defaults to `development`. Not a workstation run (`dist/` entry, no `--local-dev`, no `:prod` lifecycle event), so the workstation guard does not apply and Step 2H adds nothing. Already the case before 2H. | Verified (code); SSM list completeness is an assumption |

### 5.3 PM2 path, in order

1. `fetch-env.sh` writes `/etc/dkfinance/api.env` from SSM (`fetch-env.sh:9-12`). Verified. SSM content is unknown.
2. `deploy.sh` exports `NODE_EXTRA_CA_CERTS` only if `/etc/dkfinance/db-ca.pem` (or `DK_DB_CA_FILE`) exists
   (`:13-14`), then runs `node --env-file=... migrate` (`:17`). Verified.
3. `ecosystem.config.cjs` adds the variable to `dk-api` only, under the same condition (`:16,29`). `dk-web` is not
   given it. Verified. Because `deploy.sh` also exported it and `pm2 ... --update-env` copies the shell environment,
   `dk-web` may receive it too. This is harmless and an assumption about PM2.
4. With no CA file, behaviour is exactly as before the change. Verified by reading both conditionals.
5. `node_args` loads `api.env` only after Node has started (`ecosystem.config.cjs:24`), which is why the CA cannot come
   from `api.env`. Verified in Step 2G on Node 22.23.5.

### 5.4 Docker path, in order

1. The image sets `NODE_EXTRA_CA_CERTS=/home/node/rds-global-bundle.pem` as `ENV` (`backend.Dockerfile:24`), so it is
   present before `node dist/server.js` starts. Verified. It also applies to `docker compose run --rm api node
dist/database/cli.js ...` (`deployment-docker.md:158-164,215`).
2. The bundle is fetched during the image build (`:23`). Verified. It is the Amazon RDS bundle only, so correct for RDS.
3. `docker-compose.prod.yml` passes `DATABASE_URL`, `DATABASE_SSL`, `NODE_ENV` straight from `.env` (`:37-40`). No
   other TLS variable is set. Verified.
4. `docker-compose.yml` (local stack) uses host `db`, `NODE_ENV=development`, and `env_file: .env.docker`. The image
   still carries the RDS `ENV`, which is harmless because `DATABASE_SSL` defaults to `false`. Verified.

## 6. Node.js version compatibility

Requirement: Node.js 22 or later (`package.json:5-7`).

| Place                  | Configured version                                                  | Location                                                        | Status                                                        |
| ---------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------- |
| Repository requirement | `>=22`                                                              | `package.json:5-7`                                              | Verified                                                      |
| Type definitions       | `@types/node` 22.20.5                                               | `apps/backend/package.json:45`, `apps/frontend/package.json:30` | Verified                                                      |
| Local workstation      | **v20.20.0**                                                        | `node -v`                                                       | Verified. Below the requirement.                              |
| Version pin files      | None (`.nvmrc`, `.node-version`, `.npmrc` / `engine-strict` absent) | repository root                                                 | Verified. Nothing enforces it.                                |
| CI                     | `node-version: 22` (floating 22.x)                                  | `ci.yml:23`                                                     | Verified                                                      |
| Deploy workflow        | `node-version: 22`                                                  | `deploy.yml:20`                                                 | Verified                                                      |
| Backend image          | `node:22-bookworm-slim` (build and runtime)                         | `backend.Dockerfile:2,17`                                       | Verified                                                      |
| Frontend image         | `node:22-bookworm-slim` (build and runtime)                         | `frontend.Dockerfile:2,36`                                      | Verified                                                      |
| PM2 host               | NodeSource `setup_22.x`                                             | `docs/deployment.md:15`                                         | Docs verified. **Installed version on the host: assumption.** |
| Documentation          | "Needs Node 22, pnpm 10 and PostgreSQL 16"                          | `README.md:16`                                                  | Verified                                                      |
| Package manager        | pnpm 10.28.0 (`packageManager`, Docker `corepack prepare`)          | `package.json:4`, `backend.Dockerfile:3`                        | Verified. Consistent.                                         |

Conclusion: every automated and deployed path targets Node 22. The only non-compliant place is this workstation, and
the host's real installed version is unchecked. Node 22.23.5 was used temporarily in Steps 2G and 2H and the suites
passed on it. PostgreSQL: CI and Docker use 16 (`ci.yml:15`, compose files); this workstation had 18 installed.

## 7. CI and E2E readiness

### 7.1 What CI runs (`.github/workflows/ci.yml`)

Triggers: pull requests and pushes to `main` (`:3-5`). Runner `ubuntu-24.04` with a `postgres:16` service (`:12-16`).

| Step                             | Present | Line     | Note                                                                                                 |
| -------------------------------- | ------- | -------- | ---------------------------------------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile` | Yes     | `:24`    |                                                                                                      |
| Prettier check                   | Yes     | `:25`    |                                                                                                      |
| Typecheck, all packages          | Yes     | `:26`    |                                                                                                      |
| Frontend lint (ESLint)           | Yes     | `:27`    | Backend `lint` is `tsc --noEmit` only (`apps/backend/package.json:14`)                               |
| Unit and API tests, all packages | Yes     | `:28-29` | Shared, frontend, backend. Backend uses `TEST_DATABASE_URL` pointing at `dk_test`.                   |
| Build, all packages              | Yes     | `:30`    |                                                                                                      |
| E2E (Playwright, chromium)       | Yes     | `:31-38` | `pnpm e2e` starts its own API (4100) and frontend (3100). Uses `dk_test` through `E2E_DATABASE_URL`. |
| Failure artefacts                | Yes     | `:39-41` | Playwright results                                                                                   |
| Dependency audit                 | No      |          | `pnpm audit` is not run                                                                              |
| Secret scanning                  | No      |          |                                                                                                      |
| Real TLS database in tests       | No      |          | TLS is exercised only against fake servers                                                           |

### 7.2 Is the complete required suite covered?

- **Yes for the repository's own suites**: formatting, types, ESLint, 15 shared, 9 frontend and 233 backend tests
  (counts from the Step 2H run), build and E2E are all in the workflow. Verified from the file; actual GitHub runs
  were not observed.
- **E2E is narrow**: `apps/frontend/e2e/apply.spec.ts` has 6 tests, run on desktop and mobile projects
  (`playwright.config.ts:25-28`). Apply, credit score and callback flows only. Retries: 1 in CI (`:18`).
- **E2E and unit tests share `dk_test`** (`ci.yml:29,35`). They run one after the other, and the guards allow that
  name. Verified safe by reading the guard (`assertLocalTestDatabase`); not a defect.
- **Silent skip risk**: the TLS tests skip themselves when `openssl` is absent. If that ever happens on the runner,
  CI stays green with no TLS coverage.
- **HEAD differs from the working tree.** The committed `ci.yml` (HEAD) runs the old E2E flow with `DATABASE_URL`
  and `pnpm --filter @dk/frontend e2e`. In the working tree that frontend script deliberately exits with an error
  (`apps/frontend/package.json:13`), so the committed workflow and the working-tree packages do not match until
  everything is committed together.

### 7.3 Deploy workflow (`.github/workflows/deploy.yml`)

Runs on `v*` tags and manual dispatch (`:3-5`). Builds (`:39`), packages (`:42-48`), ships and activates
(`:57-58`). It does **not** run CI checks and does not wait for CI (I-2). A tag on a commit with a failing CI would
still deploy once the environment approval, if any, is given.

## 8. Production TLS compatibility assessment

| Route                       | Compatible with Step 2H?                                               | Conditions                                                                                          | Confidence                            |
| --------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Docker + RDS                | Yes                                                                    | `DATABASE_URL` has no TLS parameters; `DATABASE_SSL=true`; host name is the RDS endpoint            | Files verified; real values unknown   |
| Docker + non-RDS provider   | **No** until the image or compose is changed                           | A way to supply that provider's CA                                                                  | Verified                              |
| Docker + local `db` service | Yes, unchanged                                                         | `DATABASE_SSL=false`, host `db`                                                                     | Verified, with Step 2H tests          |
| PM2 + RDS                   | Yes, **after** the CA file is installed and a staging deploy proves it | `/etc/dkfinance/db-ca.pem` present and readable; SSM URL clean; no `NODE_TLS_REJECT_UNAUTHORIZED=0` | Code verified; host behaviour assumed |
| PM2 + non-RDS provider      | Yes, same conditions with the provider's CA                            | Provider confirmed first                                                                            | Code verified; provider unknown       |
| Workstation to staging      | **Blocked** until TLS and a CA are set up                              | `DATABASE_SSL=true` in the shell, CA via `NODE_EXTRA_CA_CERTS`, three-part opt-in                   | Verified (Step 2H and `.env` value)   |

No deployment configuration disables certificate verification (verified). The one real production risk is the
unverified SSM `DATABASE_URL` (I-1).

## 9. Outstanding release blockers

Items from Steps 2G and 2H, with their state after this audit. "Prod" means it affects a production release; "Staging
dev" means it only blocks developing against the shared staging database.

| Origin            | Blocker                                                                                                                            | Affects                           | State now                                        |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | ------------------------------------------------ |
| 2G B1, 2H B1      | Staging provider and certificate host name unconfirmed                                                                             | Staging dev; prod only if not RDS | Open                                             |
| 2G B2, 2H B2      | No CA file on the workstation                                                                                                      | Staging dev                       | Open                                             |
| 2G B3, 2H B3      | Staging server TLS support unknown                                                                                                 | Staging dev                       | Open                                             |
| 2G B4, 2H B4      | No read-only database role (read-only mode is a soft control)                                                                      | Staging dev                       | Open                                             |
| 2G B5 / F2        | TLS parameters could override `DATABASE_SSL`                                                                                       | Prod                              | **Fixed in the working tree** (uncommitted, I-3) |
| 2G B7 / F5, 2H B5 | PM2 route lacked a CA; untested on a real host; production URL may still have `sslmode`                                            | Prod                              | Config added; **untested** (I-1, I-5)            |
| 2G B6, 2H B6      | Workstation Node 20 versus required 22                                                                                             | Dev                               | Open (I-12)                                      |
| 2G B8, 2H B8      | Encryption keys versus existing staging data not confirmed                                                                         | Staging dev                       | Open. Not re-checked here.                       |
| 2H B7             | One unexplained first-run E2E failure                                                                                              | Prod (CI)                         | Open (I-17)                                      |
| 2H B9             | All work uncommitted                                                                                                               | Prod                              | Open, upgraded to High (I-3)                     |
| New               | Deploy not gated by CI (I-2)                                                                                                       | Prod                              | Open                                             |
| New               | Docker image trusts only the RDS bundle (I-4)                                                                                      | Prod (Docker)                     | Open                                             |
| New               | No backup or snapshot step before the first release that includes migrations 006 to 008 (I-10)                                     | Prod                              | Open                                             |
| Earlier steps     | Staging incident data (callbacks, consents, OTP rows) cleanup not approved; company identity and contact values awaiting the owner | Staging; prod content             | Not re-audited here. See Steps 1 and 2B.         |

## 10. Recommended next steps, in priority order

1. **Check the production `DATABASE_URL` yourself** (AWS console, not from this repository). If it has `sslmode` or
   another TLS parameter, remove it before any release. Confirm `DATABASE_SSL=true` and that no
   `NODE_TLS_REJECT_UNAUTHORIZED` is set. (I-1)
2. **Commit all work, including untracked files**, on a branch and open a pull request so CI runs on the real
   combination. Review the 126 entries first. (I-3)
3. **Gate the deploy on CI.** Require the CI check on `main` through branch protection, restrict deploy tags, and add
   required reviewers to the `production` environment. A reusable-workflow or `needs:` dependency is the
   repository-side option. (I-2)
4. **Decide the CA story per environment.** Confirm the provider for staging and production. For Docker, either confirm
   RDS only, or add a way to supply another CA (build argument or read-only mount). (I-4, 2G B1)
5. **Prove the PM2 CA handling on a staging host** before production: place the CA file, deploy, check
   `pm2 env <id>` and the health route. Consider making the health check fail the deploy and revert the `current`
   link automatically. (I-5, I-6)
6. **Take an RDS snapshot** before the first release that runs migrations 006 to 008, and record the production schema
   state. (I-10)
7. **Fix the documentation:** CA export for manual `seed` and `create-staff` on the PM2 host and the malformed step 7
   (`docs/deployment.md:77-78`); the `sslmode` examples in `docs/deployment-docker.md:99,250`; the RDS-only wording in
   `.env.example`; the incorrect `--local-dev` statement in the Step 2F report. (I-8, I-9, I-14, I-15)
8. **Enforce Node 22 locally:** add `.nvmrc` or `.node-version` and `engine-strict=true`, and upgrade this workstation.
   Pin the Node image digest and the GitHub Actions if reproducible builds matter. (I-12, I-16)
9. **Strengthen CI:** add a dependency audit, make the TLS tests fail (not skip) when `openssl` is missing, consider an
   admin sign-in E2E, and investigate the one-off E2E failure. (I-11, I-17)
10. **Staging development blockers:** confirm provider and CA, ask the administrator whether staging offers TLS, create
    the read-only role, and confirm the encryption keys, as described in the Step 2G and Step 2H reports. (I-13)

## 11. Audit constraints honoured

- No connection to staging, production or AWS. No SSM access. No credential read or printed.
- No `.env` file modified. For `.env` files I listed key names only.
- No migration, seed, rollback, cleanup SQL or database command. No test, build or application process was run.
- No source code, deployment configuration or workflow changed. No commit, push or deploy.
- The only file created is `docs/qa/STEP_02I_PRODUCTION_TLS_RELEASE_AUDIT.md`. Read-only `git` commands may refresh
  the Git index cache, which changes no content.
