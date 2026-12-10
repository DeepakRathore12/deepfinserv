# Phase 0B — Safe Repository Stabilization Execution Report

**Execution Date:** 2026-12-04  
**Repository:** DeepFinserv Monorepo (`dk-finance`)  
**Phase Scope:** Controlled Repository Stabilization (Branch Isolation, QA Redaction, Node 22 Alignment, Direct-Execution Guard Investigation, Non-Destructive Validation)  
**Commit Status:** **NO COMMITS CREATED** — Awaiting explicit owner approval of proposed commit groups (Section 15)

---

## 1. Execution Date

- **Date Executed:** Friday, December 4, 2026 (`2026-12-04`)

---

## 2. Starting Branch and HEAD

Prior to making any repository changes, Git state was inspected and matched the Phase 0A baseline exactly:

| Property                | Verified Starting Value                       | Matches Phase 0A Baseline? |
| ----------------------- | --------------------------------------------- | -------------------------- |
| Starting branch         | `main`                                        | Yes                        |
| Starting `HEAD` commit  | `afab9d3136408d9f38e071c8794a1add2fae7340`    | Yes (`afab9d3`)            |
| Tracked modified (` M`) | `95` files                                    | Yes                        |
| Untracked (`??`)        | `100` files                                   | Yes                        |
| Staged changes          | `0` files                                     | Yes                        |
| Deleted / renamed files | `0` files                                     | Yes                        |
| Existing local branches | `main` only (`chore/phase-0-baseline` absent) | Yes                        |

---

## 3. New Branch Name and Creation Result

- **Command Executed:** `git switch -c chore/phase-0-baseline`
- **Result:** **SUCCESS**
  - Created and switched to `chore/phase-0-baseline` at `HEAD` `afab9d3136408d9f38e071c8794a1add2fae7340`.
  - Zero `git reset`, `git stash`, `git clean`, or checkout operations were run against existing branches.
  - All `95` tracked modifications and `100` untracked files from the Phase 0A working tree were preserved intact across branch creation.

---

## 4. Final Git Status Summary

After completing Phase 0B edits (and formatting modified Markdown files with Prettier):

| Metric                        | Count / Value                                                                 |
| ----------------------------- | ----------------------------------------------------------------------------- |
| Active branch                 | `chore/phase-0-baseline`                                                      |
| Current `HEAD`                | `afab9d3136408d9f38e071c8794a1add2fae7340` (`afab9d3`)                        |
| Staged files                  | `0` (nothing staged; awaiting commit approval)                                |
| Tracked modified files (` M`) | `96` (`95` baseline + `.gitattributes`)                                       |
| Untracked files (`??`)        | `104` (`100` baseline + `.nvmrc`, `.node-version`, `.npmrc`, and this report) |
| Total uncommitted entries     | `200`                                                                         |
| Deleted or renamed files      | `0`                                                                           |
| `git diff --check`            | **PASS** (`0` whitespace or conflict-marker errors)                           |

---

## 5. Files Changed in Phase 0B and Why

Only repository configuration files approved for Node 22 / line-ending alignment, the 11 historical QA Markdown reports containing sensitive values, Prettier table alignment on the 15 `docs/qa/full-product-audit/*.md` reports (so CI's `prettier --check .` passes), and this execution report were added or updated during Phase 0B. All existing DeepFinserv application, SEO/CMS, schema, migration, E2E, and security work was preserved untouched.

| File Path                                          | Action                         | Reason                                                                                                                                                                                                              |
| -------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.nvmrc`                                           | Created (untracked)            | Pins Node.js `22.23.5` LTS for `nvm` / `fnm` / IDE tooling.                                                                                                                                                         |
| `.node-version`                                    | Created (untracked)            | Mirrors `.nvmrc` (`22.23.5`) for `nodenv` / `mise` / `asdf` / CI version managers.                                                                                                                                  |
| `.npmrc`                                           | Created (untracked)            | Enables `engine-strict=true` so `pnpm` refuses to run on unsupported Node `<22` runtimes instead of emitting a soft warning.                                                                                        |
| `.gitattributes`                                   | Modified (tracked)             | Prepended `* text=auto eol=lf` while preserving all existing explicit container LF rules (`*.sh`, `*.conf`, `*.template`, `*Dockerfile`, `docker-compose*.yml`).                                                    |
| `docs/qa/STEP_02B_STAGING_DATA_INCIDENT_REPORT.md` | Redacted in place (untracked)  | Replaced 14 staging primary-key UUIDs, 4 truncated UUID prefixes, and 4 blind-index mobile hash prefixes across tables, SQL cleanup blocks, and `\copy` statements with non-executable `[REDACTED_*]` placeholders. |
| `docs/qa/STEP_02A_PRETTIER_CI_FIX_REPORT.md`       | Redacted in place (untracked)  | Replaced staging database hostname fragment with `[REDACTED_DATABASE_HOST]`.                                                                                                                                        |
| `docs/qa/QA_MASTER_PLAN.md`                        | Redacted in place (untracked)  | Replaced staging RDS/database hostname prefix with `[REDACTED_DATABASE_HOST]`.                                                                                                                                      |
| `docs/qa/DATABASE_CONFIGURATION_REVIEW.md`         | Redacted in place (untracked)  | Replaced 4 occurrences of the real staging database name with `[REDACTED_STAGING_DB_NAME]`.                                                                                                                         |
| `docs/qa/STEP_02E_LOCAL_ENVIRONMENT_REPORT.md`     | Redacted in place (untracked)  | Replaced 2 occurrences of the real staging database name with `[REDACTED_STAGING_DB_NAME]`.                                                                                                                         |
| `docs/qa/STEP_01_COMPANY_IDENTITY_REPORT.md`       | Redacted in place (untracked)  | Replaced unconfirmed officer name, street address, phone/WhatsApp numbers, legacy brand string, and unconfirmed mailboxes with descriptive `[REDACTED_*]` placeholders.                                             |
| `docs/qa/FINAL_RELEASE_READINESS_REPORT.md`        | Redacted in place (untracked)  | Replaced unconfirmed officer, street address, phone, and mailbox strings with `[REDACTED_*]` placeholders.                                                                                                          |
| `docs/qa/RELEASE_READINESS_REPORT.md`              | Redacted in place (untracked)  | Replaced unconfirmed officer and street address fragments with `[REDACTED_*]` placeholders.                                                                                                                         |
| `docs/qa/COMPLIANCE_REVIEW.md`                     | Redacted in place (untracked)  | Replaced unconfirmed officer and street address strings with `[REDACTED_*]` placeholders.                                                                                                                           |
| `docs/qa/BUG_REPORT.md`                            | Redacted in place (untracked)  | Replaced unconfirmed officer and street address strings with `[REDACTED_*]` placeholders.                                                                                                                           |
| `docs/qa/ARCHITECTURE_AUDIT.md`                    | Redacted in place (untracked)  | Replaced unconfirmed officer and street address strings with `[REDACTED_*]` placeholders.                                                                                                                           |
| `docs/qa/full-product-audit/*.md` (15 files)       | Formatted in place (untracked) | Normalized Markdown table spacing via Prettier (zero content or finding edits) so CI's `prettier --check .` gate passes cleanly.                                                                                    |
| `docs/qa/PHASE_0B_EXECUTION_REPORT.md`             | Created (untracked)            | Phase 0B execution record required by Section 10.                                                                                                                                                                   |

---

## 6. QA Documents Retained and Redaction Results

### 6.1 Retention Verification (Option A)

All **49** original QA documentation artifacts remain present in `docs/qa/` with zero deletions, archives, or relocations:

- **29** historical QA Markdown reports in `docs/qa/*.md` (plus this new `PHASE_0B_EXECUTION_REPORT.md`, bringing `docs/qa/*.md` to `30` files).
- **15** full-product audit Markdown reports in `docs/qa/full-product-audit/*.md`.
- **5** audit defect screenshots in `docs/qa/full-product-audit/screenshots/*.png`.

### 6.2 Redaction Inventory (Sensitive Values Omitted)

| File                                                                                     | Categories Redacted                                                                                                                                                                                                     | Placeholders Applied                                                                                                                                                                                                                                 | Structure & Findings Intact?                                                                                                     |
| ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `docs/qa/STEP_02B_STAGING_DATA_INCIDENT_REPORT.md`                                       | 14 staging primary-key UUIDs (`callbacks`, `consents`, `otp_challenges`), 4 truncated callback UUID prefixes, 4 blind-index `mobile_hash` prefixes, executable SQL `IN (...)` literals, and `\copy` query UUID literals | `[REDACTED_STAGING_RECORD_ID_1]`..`[REDACTED_STAGING_RECORD_ID_14]`, `[REDACTED_HASH_PREFIX_1]`..`[REDACTED_HASH_PREFIX_4]`, plus explicit `-- REDACTED TEMPLATE ONLY` SQL comments                                                                  | Yes — full incident timeline, root cause, safety lessons, and row counts preserved; SQL cannot execute against real UUID columns |
| `docs/qa/STEP_02A_PRETTIER_CI_FIX_REPORT.md`                                             | Staging database hostname fragment (1 occurrence)                                                                                                                                                                       | `[REDACTED_DATABASE_HOST]`                                                                                                                                                                                                                           | Yes                                                                                                                              |
| `docs/qa/QA_MASTER_PLAN.md`                                                              | Staging database instance prefix (1 occurrence)                                                                                                                                                                         | `[REDACTED_DATABASE_HOST]`                                                                                                                                                                                                                           | Yes                                                                                                                              |
| `docs/qa/DATABASE_CONFIGURATION_REVIEW.md`                                               | Real staging database name (4 occurrences)                                                                                                                                                                              | `[REDACTED_STAGING_DB_NAME]`                                                                                                                                                                                                                         | Yes                                                                                                                              |
| `docs/qa/STEP_02E_LOCAL_ENVIRONMENT_REPORT.md`                                           | Real staging database name (2 occurrences)                                                                                                                                                                              | `[REDACTED_STAGING_DB_NAME]`                                                                                                                                                                                                                         | Yes                                                                                                                              |
| `docs/qa/STEP_01_COMPANY_IDENTITY_REPORT.md`                                             | Unconfirmed officer name, street address, 10-digit phone/WhatsApp number, unconfirmed mailboxes, legacy brand name                                                                                                      | `[REDACTED_OFFICER_PLACEHOLDER]`, `[REDACTED_ADDRESS_PLACEHOLDER]`, `[REDACTED_ADDRESS_FRAGMENT]`, `[REDACTED_PHONE_NUMBER]`, `[REDACTED_WHATSAPP_NUMBER]`, `[REDACTED_CONTACT_EMAIL]`, `[REDACTED_GRIEVANCE_EMAIL]`, `[REDACTED_LEGACY_BRAND_NAME]` | Yes                                                                                                                              |
| `docs/qa/FINAL_RELEASE_READINESS_REPORT.md`                                              | Unconfirmed officer, street address, phone, and mailboxes                                                                                                                                                               | `[REDACTED_OFFICER_PLACEHOLDER]`, `[REDACTED_ADDRESS_PLACEHOLDER]`, `[REDACTED_PHONE_NUMBER]`, `[REDACTED_CONTACT_EMAIL]`, `[REDACTED_GRIEVANCE_EMAIL]`                                                                                              | Yes                                                                                                                              |
| `docs/qa/RELEASE_READINESS_REPORT.md`                                                    | Unconfirmed officer and street address fragments                                                                                                                                                                        | `[REDACTED_OFFICER_PLACEHOLDER]`, `[REDACTED_ADDRESS_PLACEHOLDER]`                                                                                                                                                                                   | Yes                                                                                                                              |
| `docs/qa/COMPLIANCE_REVIEW.md`                                                           | Unconfirmed officer and street address                                                                                                                                                                                  | `[REDACTED_OFFICER_PLACEHOLDER]`, `[REDACTED_ADDRESS_PLACEHOLDER]`                                                                                                                                                                                   | Yes                                                                                                                              |
| `docs/qa/BUG_REPORT.md`                                                                  | Unconfirmed officer and street address                                                                                                                                                                                  | `[REDACTED_OFFICER_PLACEHOLDER]`, `[REDACTED_ADDRESS_PLACEHOLDER]`                                                                                                                                                                                   | Yes                                                                                                                              |
| `docs/qa/ARCHITECTURE_AUDIT.md`                                                          | Unconfirmed officer and street address                                                                                                                                                                                  | `[REDACTED_OFFICER_PLACEHOLDER]`, `[REDACTED_ADDRESS_PLACEHOLDER]`                                                                                                                                                                                   | Yes                                                                                                                              |
| Remaining 38 QA files (`18` in `docs/qa/*.md` + `20` in `docs/qa/full-product-audit/**`) | Audited across all regex patterns; zero real staging IDs, hosts, secrets, or personal contact details present                                                                                                           | None needed                                                                                                                                                                                                                                          | Yes (untouched)                                                                                                                  |

### 6.3 Post-Redaction Verification & Reviewed Synthetic / Uncertain Items

1. **Regex Re-Scan Across `docs/qa/`:** Re-scanned all QA files for UUIDs (`[0-9a-f]{8}-...`), staging host fragments, staging DB name, blind-index hash prefixes, real credentials/keys/URLs, 10-digit Indian phone numbers, and email addresses — **0 sensitive matches remain**.
2. **Reviewed Synthetic Values Intentionally Preserved (per Redaction Rules):**
   - `Meera Shah` / `Pune` in `STEP_02B_STAGING_DATA_INCIDENT_REPORT.md`: explicitly documented Playwright E2E synthetic fixture persona, not a real customer.
   - `ss-stag-db.example.invalid` / `app_staging` in `STEP_02C_DEVELOPMENT_DATABASE_ISOLATION_REPORT.md`: RFC 2606 `.invalid` synthetic unit-test fixture.
   - `postgres://dk:dk@localhost:5432/dk_test` and `postgres://dk:dk@localhost:5432/dk_e2e`: disposable local CI/test service defaults.
   - `you@example.com`, `asha@example.com`, `hello@qa-test.in`, `locktest@deepfinserv.test`, and `98765 43210`: synthetic UI/test placeholders.
   - `deepfinserv.in` / `deepfinserv.com`: public application domain configuration (not personal contact information).
3. **Non-QA Source Test Fixtures Flagged for Manual Owner Review (Untouched in Phase 0B):**
   - `apps/backend/tests/db-guard.test.ts:36` contains the real staging database name inside a `localhost:5432` negative test fixture (`'local host, staging database name'`).
   - `apps/frontend/src/lib/frontend.test.ts:54` contains a negative regex assertion referencing the old placeholder officer/address/phone/email tokens to verify `SITE` never ships them by default.
   - Neither source test file was modified in Phase 0B so existing test suites remain untouched pending owner review (see Section 16).

---

## 7. Node.js 22 Configuration Changes

### 7.1 Repository Configuration Audit & Alignment

| Target                             | Previous State                                  | Phase 0B State                                     | Notes                                                                                                        |
| ---------------------------------- | ----------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `package.json` `engines.node`      | `">=22"`                                        | `">=22"` (preserved)                               | Already enforces Node 22+.                                                                                   |
| `package.json` `packageManager`    | `"pnpm@10.28.0"`                                | `"pnpm@10.28.0"` (preserved)                       | Lockfile `pnpm-lock.yaml` untouched.                                                                         |
| `.nvmrc`                           | Absent                                          | `22.23.5`                                          | Matches the SHA-256 verified Node 22 LTS runtime used in QA audits.                                          |
| `.node-version`                    | Absent                                          | `22.23.5`                                          | Identical to `.nvmrc`.                                                                                       |
| `.npmrc`                           | Absent                                          | `engine-strict=true`                               | Verified: invoking `pnpm` under Node `v20.20.0` now fails closed with `ERR_PNPM_UNSUPPORTED_ENGINE`.         |
| `.gitattributes`                   | Container-specific LF rules only                | `* text=auto eol=lf` + existing container LF rules | Enforces consistent LF line endings across Windows/Linux checkouts without conflicting with container rules. |
| `.github/workflows/ci.yml`         | `actions/setup-node@v4` with `node-version: 22` | Preserved (`node-version: 22`)                     | Compatible with `.nvmrc` / `engines.node >=22`.                                                              |
| `.github/workflows/deploy.yml`     | `actions/setup-node@v4` with `node-version: 22` | Preserved (`node-version: 22`)                     | Production deployment behavior unchanged.                                                                    |
| `infra/docker/backend.Dockerfile`  | `FROM node:22-bookworm-slim` + `pnpm@10.28.0`   | Preserved                                          | Build and runtime stages already run Node 22 + `pnpm@10.28.0`.                                               |
| `infra/docker/frontend.Dockerfile` | `FROM node:22-bookworm-slim` + `pnpm@10.28.0`   | Preserved                                          | Build and runtime stages already run Node 22 + `pnpm@10.28.0`.                                               |

### 7.2 Safe Windows Workstation Upgrade Steps (Host Currently Runs Node `v20.20.0`)

Per Phase 0B restrictions, the global Windows installation (`C:\Program Files\nodejs\node.exe`, currently `v20.20.0`) and system `PATH` were **not** modified. Once ready (and after closing any active `pnpm dev` session cleanly), upgrade the workstation using **one** of these non-destructive options:

#### Option 1 — Version Manager (`fnm` or `nvm-windows`, Recommended)

1. Install Fast Node Manager (`winget install Schniz.fnm`) or `nvm-windows`.
2. Open a new PowerShell window in the repository root and install the pinned `.node-version` / `.nvmrc` release:
   ```powershell
   fnm install
   fnm use
   ```
3. Enable Corepack so `pnpm@10.28.0` from `package.json` is used automatically:
   ```powershell
   corepack enable
   ```

#### Option 2 — Official Node.js 22 LTS Windows Installer

1. Download `node-v22.23.5-x64.msi` (or current Node 22 LTS `.msi`) from `https://nodejs.org/dist/v22.23.5/` and verify its SHA-256 against `SHASUMS256.txt`.
2. Run the `.msi` installer, reopen PowerShell/Cursor terminals, and run `corepack enable`.

#### Verification Commands After Upgrading

```powershell
node -v          # Expected: v22.23.5 (or >= v22.0.0)
pnpm -v          # Expected: 10.28.0
pnpm -r typecheck # Should run cleanly with 0 engine warnings under engine-strict=true
```

---

## 8. Direct-Execution Database Guard Investigation and Outcome

### 8.1 Entry Points and Authorization Call Chain Inspected

All backend and database entry points declared in `apps/backend/package.json` and `apps/backend/tsup.config.ts` were traced statically:

| Entry Point (Source -> Compiled)                                                          | Loads `env.ts`? | Calls `db.ts`?                       | Guard Functions Invoked                                                                                                                              |
| ----------------------------------------------------------------------------------------- | --------------- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/server.ts` -> `dist/server.js`                                                       | Yes             | Yes (`createDbConnection`)           | `assertTestModeDatabaseSafety` -> `assertWorkstationDatabaseSafety(url, 'server')` -> `assertSecureDatabaseTls`                                      |
| `src/database/cli.ts` -> `dist/database/cli.js` (`migrate`, `rollback`, `seed`, `status`) | Yes             | Yes (`cliCommand` set before import) | Same 3 guards in `db.ts`, plus `cli.ts:15` calls `assertDisposableLocalDatabase(env.DATABASE_URL, 'migrate:rollback')` unconditionally on `rollback` |
| `src/database/create-staff.ts` -> `dist/database/create-staff.js`                         | Yes             | Yes (`cliCommand = 'staff:create'`)  | Same 3 guards in `db.ts` (`command = 'staff:create'`)                                                                                                |
| `src/database/check.ts` (`tsx` dev utility, not bundled in `dist/`)                       | Yes             | No (static URL inspector)            | Calls `parseDatabaseTarget` + `assertWorkstationDatabaseSafety` + `inspectTlsReadiness` without opening a socket                                     |

### 8.2 Confirmed Direct-Execution Bypass Mechanism

In `apps/backend/src/config/db-guard.ts:182-193`:

```ts
export function isWorkstationRun(
  argv: readonly string[] = process.argv,
  procEnv: NodeJS.ProcessEnv = process.env,
): boolean {
  if (argv.includes(LOCAL_DEV_FLAG)) return true;
  const entry = argv[1] ?? '';
  if (/\.[cm]?ts$/i.test(entry)) return true;
  const lifecycle = procEnv.npm_lifecycle_event ?? '';
  if (lifecycle.endsWith(':prod')) return true;
  return false;
}
```

When a developer or script runs a compiled entry point **directly with `node`** outside `pnpm` `:prod` scripts and without `--local-dev` — for example:

- `node --env-file=apps/backend/.env apps/backend/dist/server.js`
- `node --env-file=apps/backend/.env apps/backend/dist/database/cli.js migrate`
- `node --env-file=apps/backend/.env apps/backend/dist/database/cli.js seed`
- `node --env-file=apps/backend/.env apps/backend/dist/database/create-staff.js`

the following occurs:

1. `argv[1]` ends in `.js` (not `.ts`), `--local-dev` is absent, and `npm_lifecycle_event` is empty -> **`isWorkstationRun()` returns `false`**.
2. `assertWorkstationDatabaseSafety()` (`db-guard.ts:216`) immediately returns `{ applies: false, remoteOptIn: false, readOnly: false }`, **bypassing** both:
   - the remote database block (`REMOTE STAGING/CLOUD DATABASE BLOCKED IN LOCAL DEVELOPMENT`), and
   - `assertWriteCommandAllowed()` for `migrate`, `seed`, and `staff:create`.
3. `assertSecureDatabaseTls()` (`db-guard.ts:392-398`) enforces TLS only when `(nodeEnv === 'production') || (workstation && !target.isLocal)`. If `apps/backend/.env` has `NODE_ENV=development` and `DATABASE_SSL=false` while pointing at remote staging, direct `node dist/*.js` execution **also bypasses workstation remote-TLS enforcement**.
4. **Controls that STILL hold even under direct `node dist/*.js` execution:**
   - `node dist/database/cli.js rollback` **remains hard-blocked** on non-disposable/remote databases because `cli.ts:15` calls `assertDisposableLocalDatabase()` unconditionally regardless of `isWorkstationRun()`.
   - `NODE_ENV=test` or `OTP_ECHO=true` **remains hard-blocked** on non-`*_test`/`*_e2e` databases because `db.ts:31` calls `assertTestModeDatabaseSafety()` unconditionally.
   - `NODE_ENV=production` still enforces `DATABASE_SSL=true` and `rejectUnauthorized: true`.

### 8.3 Why a Fail-Closed Fix Requires Environment Configuration Approval (Stopped & Reported per Section 2)

Inspecting deployment artifacts revealed why `node dist/server.js` and `node dist/database/cli.js migrate` currently evaluate `isWorkstationRun() === false` by design (`apps/backend/tests/db-guard.test.ts:119-120`, `apps/backend/tests/remote-dev-safety.test.ts:42-47`):

1. **Production & Staging Runtime Commands Are Identical:**
   - `infra/docker/backend.Dockerfile:28`: `CMD ["node", "dist/server.js"]`
   - `ecosystem.config.cjs:20`: `script: 'dist/server.js'`
   - `infra/scripts/deploy.sh:16`: `node dist/database/cli.js migrate`
   - `docs/deployment-docker.md:158-165`: `docker compose ... exec api node dist/database/cli.js migrate` and `seed`
2. **`NODE_ENV=development` Cannot Safely Distinguish Workstation vs Deployed Demo/Staging:**
   - `docs/deployment-docker.md:144-165` and `.env.example:51-54` explicitly document running the Docker stack in demo/staging mode with `NODE_ENV=development` (`OTP_PROVIDER=console` without `OTP_ECHO`) against non-loopback Postgres container host `db` (or remote RDS). Treating `NODE_ENV !== 'production'` as workstation would break documented Docker demo/staging startup and migrations.

### 8.4 Proposed Fail-Closed Remediation (For Separate Phase 1 Review & Approval)

Per Section 2 (_"If a safe fix requires changing database behavior or environment configuration, stop and report the proposed change instead of implementing it"_), `db-guard.ts` was **left untouched** in Phase 0B. The recommended fail-closed design for owner approval is:

1. **Invert Execution Context Classification (Fail Closed by Default):**
   - Introduce an explicit deployed-runtime marker `DK_RUNTIME_CONTEXT=deployed` (set **only** in `infra/docker/backend.Dockerfile`, `ecosystem.config.cjs`, `infra/scripts/deploy.sh`, and `/etc/dkfinance/api.env` — and **explicitly rejected** if present in a local `.env` alongside `npm_lifecycle_event` or `--local-dev`).
   - Update `isWorkstationRun()` so **every** invocation (`tsx src/*.ts`, `pnpm *:prod`, or raw `node dist/*.js`) defaults to **workstation rules (`true`)** unless `DK_RUNTIME_CONTEXT === 'deployed'` is explicitly set by the container/PM2/deploy harness.
2. **Preserve Local Development Workflows:**
   - Local `postgres://localhost:5432/deepfinserv_dev` continues to work seamlessly for `pnpm dev`, `node dist/server.js`, `migrate`, `seed`, and `staff:create` because `target.isLocal` is `true` on workstation runs.
   - Remote staging access from a workstation remains blocked for `node dist/*.js` just like `pnpm dev`, requiring explicit `--allow-remote-staging-db` + `DATABASE_SSL=true` (and still blocking `migrate` / `seed` / `staff:create` on workstation runs).

---

## 9. Validation Commands and Results

All validations executed in Phase 0B were strictly static, read-only, or in-memory unit checks with **zero database or network connections**:

| Check                                               | Command                                                                                             | Exit Code      | Result                                                                                                                |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------- |
| Branch & `HEAD` check                               | `git branch --show-current` / `git rev-parse HEAD`                                                  | `0`            | `chore/phase-0-baseline` at `afab9d3136408d9f38e071c8794a1add2fae7340`                                                |
| Host runtime check                                  | `node -v` / `pnpm -v`                                                                               | `0`            | Host runs `v20.20.0` / `pnpm 10.28.0` (untouched per Windows rule)                                                    |
| `.npmrc` `engine-strict=true` enforcement proof     | `pnpm -r typecheck`                                                                                 | `1` (Expected) | **PASS** — Fails closed on Node `v20.20.0` with `ERR_PNPM_UNSUPPORTED_ENGINE (Expected version: >=22, Got: v20.20.0)` |
| Workspace TypeScript check (offline `tsc --noEmit`) | `pnpm --config.engine-strict=false -r typecheck`                                                    | `0`            | **PASS** — `packages/shared`, `apps/backend`, and `apps/frontend` compiled with `0` errors                            |
| Frontend ESLint check                               | `pnpm --config.engine-strict=false --filter @dk/frontend lint`                                      | `0`            | **PASS** — `0` errors, `0` warnings                                                                                   |
| Isolated pure unit tests (`@dk/shared`)             | `pnpm --config.engine-strict=false --filter @dk/shared test`                                        | `0`            | **PASS** — `15/15` pure math, Zod, offer-engine, and SEO schema tests passed (`569ms`, zero DB/network I/O)           |
| Full-repository Prettier check                      | `pnpm --config.engine-strict=false exec prettier --check .`                                         | `0`            | **PASS** — Every file across the entire repository (including all 45 QA Markdown files) passes Prettier               |
| Whitespace & conflict marker check                  | `git diff --check`                                                                                  | `0`            | **PASS** — Clean LF endings, zero whitespace errors                                                                   |
| QA sensitive-pattern validation                     | Ripgrep across `docs/qa/` for UUIDs, staging host/DB names, hash prefixes, secrets, phones, emails  | `0`            | **PASS** — `0` sensitive matches across all 50 `docs/qa/` items (`49` retained + this report)                         |
| Protected file SHA-256 verification                 | `Get-FileHash -Algorithm SHA256` on `.env*`, migrations `006–008`, `postgres.log`, `pnpm-lock.yaml` | `0`            | **PASS** — `10/10` hashes identical to pre-Phase-0B baseline                                                          |
| `postgres.log` ignore check                         | `git check-ignore -v postgres.log`                                                                  | `0`            | **PASS** — Matched by `.gitignore:8:*.log`                                                                            |

_Intentionally NOT executed per Section 7 safety rules:_ `pnpm e2e`, `pnpm test` (root), `pnpm --filter @dk/backend test` (whose `vitest.config.ts` runs `tests/global-setup.ts` and connects to PostgreSQL), `pnpm --filter @dk/frontend test` (whose `sitemap()` test invokes internal API `fetch` helpers), migrations, seeds, Docker builds, or deployment scripts.

---

## 10. Confirmation: Migrations 006–008 Untouched & Status UNKNOWN

- **Staging Application Status:** **`UNKNOWN`** (no database connection was attempted or permitted).
- **Files Preserved Byte-for-Byte (Verified via SHA-256):**
  - `apps/backend/src/database/migrations/006_seo_content.ts` — `C6525B70E3DAA7361B45BB2383ED38B7B9CBBB84F598E3CF7596D44859D7A074` (`UNCHANGED`)
  - `apps/backend/src/database/migrations/007_page_documents.ts` — `0090E0BFEB0E0D2C79836FD9A5AEBD0F1509FFB07782CE84865387EF968CDD20` (`UNCHANGED`)
  - `apps/backend/src/database/migrations/008_seo_landings.ts` — `A1E91856B80FA8A8BFB363DA84FBD4549990B37216BC9D7C76F67BD1166EA341` (`UNCHANGED`)

---

## 11. Confirmation: Zero Database Connections or SQL Operations Performed

- **Confirmed:** Zero connections were opened to staging, production, AWS RDS, or any local PostgreSQL instance. Zero SQL queries, migrations, rollbacks, seeds, cleanup statements, or database-backed tests were executed during Phase 0B.

---

## 12. Confirmation: Zero `.env`, Secrets, Credentials, or Encryption Keys Changed

All environment files and lockfiles were verified byte-for-byte identical before and after Phase 0B via SHA-256:

- `.env.example` — `EAD9C4674A4CFFBA37BB5CB2547FB3EF531E0912EDF38AD227E6C22B2E283DF6` (`UNCHANGED`)
- `apps/backend/.env` — `576398DDBE4BDA8342C56CA1D8C60B7E10AE9E7D84CAED9368C538CA190EE280` (`UNCHANGED`)
- `apps/backend/.env.example` — `299940B8DB56D65AF40CE7DE491D1BD957A98BE485C44EFDA3C32E6DEF582803` (`UNCHANGED`)
- `apps/frontend/.env.example` — `D924BDC7818B82DEB3B6CF21A9A24FD9246C774B1E263692A497722259847AAF` (`UNCHANGED`)
- `apps/frontend/.env.local` — `93FD6F0EE83700A5487EE6B77787484F97BA971773A01784EC2FF0F1EC71BC68` (`UNCHANGED`)
- `pnpm-lock.yaml` — `2F2CC807F47874D0D4F86B2189E0C9E233A4B674B3BB57437011BA7C5630FDD6` (`UNCHANGED`)

---

## 13. Confirmation: Existing Development Process Not Interrupted

- **Confirmed:** The active `pnpm dev` terminal session (`pid` running Next.js dev server on `http://localhost:3000`) was neither stopped, restarted, signaled, nor interfered with at any point during Phase 0B.

---

## 14. Confirmation: `postgres.log` Preserved and Ignored

- **Confirmed:** Root `postgres.log` was preserved untouched (`SHA-256: EADF95E117467799896D2FBE52E269898A853964B8151893EF5B125E948CB9D3`, `UNCHANGED`) and remains ignored by `.gitignore` rule `*.log` (`git status` does not list `postgres.log`).

---

## 15. Proposed Commit Groups Awaiting Explicit Owner Approval

**No commits or `git add` operations have been executed.** Below are the proposed logical commit groups to stabilize `chore/phase-0-baseline`. Phase 0B stabilization commits (Groups 1–2) can be committed first, followed by structured commits for the preserved existing DeepFinserv workstreams (Groups 3A–3F), or grouped per owner preference:

### Commit Group 1 — Repository Runtime & Node.js 22 Alignment

- **Proposed Message:** `chore(repo): pin Node 22.23.5 runtime, enforce engine-strict, and normalize LF line endings`
- **Exact Files (4):**
  - `.nvmrc`
  - `.node-version`
  - `.npmrc`
  - `.gitattributes`
- **Summary of Modifications:** Adds `.nvmrc` and `.node-version` pinned to `22.23.5`, enables `engine-strict=true` in `.npmrc`, and prepends `* text=auto eol=lf` to `.gitattributes` alongside existing container LF rules.
- **Validation Performed:** `pnpm -r typecheck` verified to fail closed on Node 20 (`ERR_PNPM_UNSUPPORTED_ENGINE`); `git diff --check` and Prettier verified clean.
- **Remaining Risks:** Developers on Windows still running Node 20 locally must upgrade to Node 22 (Section 7.2) before running `pnpm` commands without `--config.engine-strict=false`.

### Commit Group 2 — Database Execution Guard Hardening (`DEFERRED / BLOCKED ON ENV DESIGN APPROVAL`)

- **Status:** **No files modified in Phase 0B** (per Section 2 stop-and-report rule because a fail-closed fix requires adding an explicit runtime context variable such as `DK_RUNTIME_CONTEXT=deployed` to Docker, PM2, `deploy.sh`, and `/etc/dkfinance/api.env`).
- **Existing Baseline Safety Infrastructure Preserved for Separate Commit (Group 3A below):** `apps/backend/src/config/db-guard.ts`, `apps/backend/src/database/check.ts`, `apps/backend/scripts/e2e-stack.ts`, and `apps/backend/tests/{db-guard,dev-guard.cli,readonly-options,remote-dev-safety,tls-enforcement,tls-readiness}.test.ts`.

### Commit Group 3 — QA Documentation Retention & Redaction (All 50 `docs/qa/` Artifacts)

- **Proposed Message:** `docs(qa): retain redacted historical QA reports, full product audit, and Phase 0B report`
- **Exact Files (50):**
  - `29` retained historical reports in `docs/qa/*.md` (`11` redacted in Phase 0B + `18` clean)
  - `1` Phase 0B execution report: `docs/qa/PHASE_0B_EXECUTION_REPORT.md`
  - `15` full-product audit reports in `docs/qa/full-product-audit/*.md`
  - `5` defect screenshots in `docs/qa/full-product-audit/screenshots/*.png`
- **Summary of Modifications:** Retains the complete historical and full-product audit trail under Option A with all staging UUIDs, staging hostnames/DB names, blind-index hash prefixes, executable cleanup SQL literals, and unconfirmed personal/company contact strings redacted.
- **Validation Performed:** Post-redaction multi-pattern regex scan (`0` sensitive matches), `prettier --check` (`PASS`), `git diff --check` (`PASS`).
- **Remaining Risks:** None in `docs/qa/`.

### Commit Group 4 — Preserved Existing DeepFinserv Workstreams (145 Remaining Baseline Files — Recommended Sub-Splits)

To avoid one monolithic commit for the 145 pre-existing modified/untracked baseline files, we recommend committing them in clean, reviewable sub-commits on `chore/phase-0-baseline` once approved:

1. **Group 4A — Database Isolation, TLS Enforcement & E2E Harness (`24` files):** `apps/backend/src/config/{db-guard,db,env}.ts`, `apps/backend/src/database/{check,cli,create-staff}.ts`, `apps/backend/scripts/e2e-stack.ts`, `apps/backend/tests/{global-setup,helpers,db-guard,dev-guard.cli,readonly-options,remote-dev-safety,tls-enforcement,tls-readiness}.ts`, `apps/frontend/playwright.config.ts`, `apps/backend/.env.example`, `.env.example`, `package.json`, `apps/backend/package.json`, `apps/frontend/package.json`. _(Note: confirm whether `apps/backend/tests/db-guard.test.ts:36` should first replace the literal staging DB name with a generic non-test DB name.)_
2. **Group 4B — Shared Schemas, Validation Hardening & Migrations 006–008 (`15` files):** `packages/shared/**`, `apps/backend/src/database/migrations/{001..008}_*.ts`, `apps/backend/src/database/seeds/index.ts`.
3. **Group 4C — Backend Security, RBAC, Public/Admin & SEO CMS APIs (`21` files):** `apps/backend/src/{app,server}.ts`, `apps/backend/src/middlewares/**`, `apps/backend/src/modules/**`, `apps/backend/src/utils/**`, `apps/backend/tests/{public,admin,seo}.test.ts`.
4. **Group 4D — Frontend Public Site, Company Identity Env Gating, Admin CRM & SEO Portal (`74` files):** `apps/frontend/src/**`, `apps/frontend/e2e/**`, `apps/frontend/next.config.ts`, `apps/frontend/eslint.config.mjs`, `apps/frontend/.env.example`, `.prettierignore`, `README.md`. _(Note: review `apps/frontend/next-env.d.ts` `.next/dev/types` import and `tools-svg.py` disposition before staging.)_
5. **Group 4E — CI/CD, Docker & Deployment Wiring (`10` files):** `.github/workflows/{ci,deploy}.yml`, `infra/**`, `docker-compose*.yml`, `ecosystem.config.cjs`, `docs/deployment*.md`.
6. **Hold / Do Not Stage Until Owner Confirms (`1` file):** `tools-svg.py` (preserved untracked in working tree per Section 6; confirm whether to commit under `scripts/` or add to `.gitignore`).

---

## 16. Outstanding Risks and Owner Decisions Required

1. **Explicit Approval to Stage & Commit:** Confirm whether to proceed with Commit Groups 1, 3, and 4A–4E (or only Groups 1 & 3 first while leaving application work uncommitted for Phase 1 fixes).
2. **Fail-Closed Direct-Execution Guard Design (Section 8.4):** Approve introducing `DK_RUNTIME_CONTEXT=deployed` across `db-guard.ts`, `backend.Dockerfile`, `ecosystem.config.cjs`, `deploy.sh`, and `/etc/dkfinance/api.env` in Phase 1 so direct `node dist/*.js` invocations fail closed on workstations by default.
3. **Staging Migrations `006–008` Status (`UNKNOWN`):** Owner/DBA must verify out-of-band (via read-only `knex_migrations` inspection on staging) whether `006_seo_content`, `007_page_documents`, and `008_seo_landings` have already run on staging before any future staging deploy.
4. **Two Source Test Fixtures Containing Legacy Literal Tokens:** Confirm whether Phase 1 should replace the real staging DB name in `apps/backend/tests/db-guard.test.ts:36` (on a `localhost` negative test URL) with a generic name (`app_staging_db`) and generalize the negative regex in `apps/frontend/src/lib/frontend.test.ts:54`.
5. **Windows Workstation Node.js Upgrade:** Upgrade local Windows Node `v20.20.0` to `v22.23.5` LTS using the steps in Section 7.2 so `pnpm` works natively with `.npmrc` (`engine-strict=true`).
6. **Local `apps/backend/.env` Still Points at Remote Staging:** Kept untouched per safety rules; owner should manually switch `DATABASE_URL` in `apps/backend/.env` to `postgres://localhost:5432/deepfinserv_dev` when ready for local database-backed development.
