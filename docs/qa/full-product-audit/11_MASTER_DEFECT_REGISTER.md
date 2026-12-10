# 11 — Master Defect Register (`DEF-001` – `DEF-056`)

- **Audit Date**: 2026-12-04
- **Total Defects Catalogued**: **56** (`2 P0` | `12 P1` | `22 P2` | `15 P3` | `5 P4`)
- **Evidence Legend**:
  - `REPRODUCED` — Empirically triggered in isolated local API / PostgreSQL 18 / Playwright browser harness.
  - `CLI-AUDIT` — Verified via static/dependency CLI execution (`pnpm audit`, `next build`, etc.).
  - `CODE-AUDIT` — Verified directly from exact repository source/configuration inspection.

---

## 1. Severity Distribution by Module

| Module                                   |  P0   |   P1   |   P2   |   P3   |  P4   | Total  |
| :--------------------------------------- | :---: | :----: | :----: | :----: | :---: | :----: |
| **Security & Authentication**            |   1   |   3    |   4    |   2    |   1   | **11** |
| **Business Workflows & Privacy/Consent** |   1   |   3    |   3    |   1    |   0   | **8**  |
| **Backend APIs & Performance**           |   0   |   1    |   2    |   4    |   0   | **7**  |
| **Database & Migrations**                |   0   |   0    |   2    |   2    |   1   | **5**  |
| **Frontend Functional & UI/UX**          |   0   |   2    |   5    |   2    |   2   | **11** |
| **SEO & Digital Marketing**              |   0   |   1    |   2    |   2    |   1   | **6**  |
| **Accessibility (WCAG 2.1 AA)**          |   0   |   0    |   2    |   0    |   0   | **2**  |
| **DevOps, CI/CD & Workspace Hygiene**    |   0   |   2    |   2    |   2    |   0   | **6**  |
| **TOTAL**                                | **2** | **12** | **22** | **15** | **5** | **56** |

---

## 2. Detailed Defect Specifications — P0 (Critical) & P1 (High)

### `DEF-001` — Stored XSS Filter Bypass in SEO Landing HTML Sanitizer

- **Severity**: **P0 (Critical)**
- **Module**: Security / SEO CMS / Frontend
- **File & Line**: `apps/backend/src/modules/seo/sanitize-html.ts:68`, `apps/frontend/src/components/seo/LandingEditor.tsx:95`, `apps/frontend/src/app/(site)/[product]/[[...location]]/page.tsx:91,117,123`, `apps/frontend/next.config.ts:12`
- **Reproduction Steps**:
  1. Authenticate as `seo_manager` or `admin` and call `POST /api/v1/seo/landing-pages` with `shortDescription: '<a/href="javascript:alert(1)">click</a>'` or `mainDescription: '<iframe/srcdoc="&#60;script&#62;alert(1)&#60;/script&#62;"></iframe>'`.
  2. Publish the page and load `/{product}/{state}` (or view the live preview pane inside `/seo/landing-pages/[id]`).
- **Expected Result**: All non-allowlisted tags (`iframe`) and `javascript:` / `data:` URIs are stripped regardless of HTML5 attribute delimiter syntax.
- **Actual Result**: Regex `/<\/?([a-z0-9]+)(\s[^>]*)?>/gi` requires `\s` after tag name; HTML5 slash-delimited attributes pass through untouched into `dangerouslySetInnerHTML`, while CSP allows `script-src 'unsafe-inline'`.
- **Evidence**: `REPRODUCED` (`bypass1: true`, `bypass2: true` in isolated probe).
- **Business Impact**: Persistent XSS on public loan landing pages where applicants submit OTPs and PANs, plus privilege escalation from `seo_manager` against `admin` sessions inside `/seo`.
- **Recommended Fix**: Replace regex sanitization in both `sanitize-html.ts` and `LandingEditor.tsx` with `sanitize-html` (backend) and `dompurify` (frontend) enforcing explicit tag/attribute/scheme allowlists.
- **Owner Approval Required**: No (mandatory security fix).

---

### `DEF-002` — 30-Minute Lead Reuse Corrupts Applied Leads & Silently Drops Second Application

- **Severity**: **P0 (Critical)**
- **Module**: Business Workflow / Backend (`leads` & `applications`)
- **File & Line**: `apps/backend/src/modules/public/routes.ts:143-166, 210-211, 224-244`
- **Reproduction Steps**:
  1. Verify OTP and create a `personal-loan` lead for `₹3,00,000`, fetch offers, and submit `POST /api/v1/applications` (`App #1` created; `leads.status` remains `'new'`).
  2. Within 30 minutes, verify OTP with the same mobile and submit `POST /api/v1/leads` for `personal-loan` at `₹8,00,000`, then `GET /leads/:id/offers` and `POST /api/v1/applications`.
- **Expected Result**: Once a lead has a submitted application, a new enquiry creates a fresh `leads` row with fresh ₹8L offers and a distinct `DK...` application record.
- **Actual Result**: `POST /leads` reuses the applied lead (`status = 'new'`), overwrites `leads.amount` to `800000` (corrupting historical lead data for `App #1`), skips offer recomputation (`if (!hasApplication)`), serves stale ₹3L offers, and `POST /applications` returns `App #1`'s `referenceNo` without saving `App #2` or its bureau consent.
- **Evidence**: `REPRODUCED` (`sameLeadReusedAfterApp: true`, `leadAmountOverwrittenOnAppliedLead: true`, `offersStuckAtOld300k: true`, `secondAppReturnedOldRefWithoutSavingNewAmount: true`).
- **Business Impact**: Silent loss of customer loan applications, corrupted underwriting audit trail (`leads.amount` disagrees with `offer_snapshots` and `applications`), and missing bureau consent record for the second submission.
- **Recommended Fix**: Update `leads.status` (e.g., to `'contacted'` or `'submitted'`) inside `POST /applications` transaction AND add `.whereNotExists(db('applications').whereRaw('applications.lead_id = leads.id'))` to the 30-minute reuse lookup at `public/routes.ts:147`.
- **Owner Approval Required**: Yes (confirm desired multi-application cooldown rule).

---

### `DEF-003` — Bulk Unmasked Plaintext PAN & Customer PII Exposed to `agent` Role

- **Severity**: **P1 (High)**
- **Module**: Security / Privacy / Admin RBAC
- **File & Line**: `apps/backend/src/modules/admin/routes.ts:298-361`
- **Reproduction Steps**: Log in as `role = 'agent'` and request `GET /api/v1/admin/queues/credit-score`.
- **Expected Result**: Restricted to authorized role and PAN masked (`XXXXXX5678K`) matching `GET /admin/leads/:id` (`line 183`), with per-entity audit trail.
- **Actual Result**: Returns up to 25 rows/page containing decrypted plaintext `pan` (`FGHIJ5678K`), `full_name`, and `mobile`, while logging `entity_id: null` in `audit_log`.
- **Evidence**: `REPRODUCED` (`status: 200`, `panPlaintextExposed: true`, `panSample: 'FGHIJ5678K'`).
- **Business Impact**: Bulk insider PAN/PII exfiltration risk and violation of data-minimization / RBI digital lending controls.
- **Recommended Fix**: Apply `maskPan(decrypt(r.pan_enc))` and `maskMobile(...)` on queue list responses; restrict full reveal to an individual detail endpoint with `entity_id` audit logging.
- **Owner Approval Required**: No.

---

### `DEF-004` — Silent Fabrication of Consent on `/callbacks` & Zero Consent Capture on `/partners` and `/grievances`

- **Severity**: **P1 (High)**
- **Module**: Business Workflow / Privacy (DPDP Act 2023)
- **File & Line**: `apps/backend/src/modules/public/routes.ts:281-342`, `apps/frontend/src/components/forms/CallbackForm.tsx:31-101`, `PartnerForm.tsx`, `GrievanceForm.tsx`
- **Reproduction Steps**: Submit valid requests to `POST /api/v1/callbacks`, `POST /api/v1/partners`, and `POST /api/v1/grievances` (none include a consent field), then inspect `consents`.
- **Expected Result**: Every PII-collecting form requires an explicit unchecked consent checkbox (`consent: z.literal(true)`); backend never inserts `consents` without affirmative user action.
- **Actual Result**: `/callbacks` silently inserts `consents(purpose='contact', text_version='c-2026-11b')` despite zero checkbox on `CallbackForm.tsx`; `/partners` and `/grievances` store encrypted PII with `0` consent records.
- **Evidence**: `REPRODUCED` (`unconsentedPurposesRecorded: [{ purpose: 'contact', text_version: 'c-2026-11b' }]`, `partnerConsentsCount: 0`, `grievanceConsentsCount: 0`).
- **Business Impact**: Regulatory non-compliance under India's DPDP Act 2023 (fabricated consent evidentiary trail on callbacks; unconsented PII processing on partner/grievance forms).
- **Recommended Fix**: Add `consent: z.literal(true)` to `callbackSchema`, `partnerSchema`, and `grievanceSchema`, add explicit checkboxes linking `/privacy` to all three UI forms, and record versioned consent rows only upon validation.
- **Owner Approval Required**: **Yes** (legal approval of consent wording).

---

### `DEF-005` — Zod vs PostgreSQL `varchar` Length Mismatch Causes Unhandled `HTTP 500`

- **Severity**: **P1 (High)**
- **Module**: Backend API / Shared Validation / Database
- **File & Line**: `packages/shared/src/validation.ts:25,30`, `apps/backend/src/database/migrations/004_requests.ts:25,29,40,44,54`, `003_leads.ts:83`
- **Reproduction Steps**: Submit `POST /api/v1/callbacks`, `/partners`, or `/grievances` with an `85`-character `name` or `65`-character `city`.
- **Expected Result**: Either accepted cleanly (`201`) or rejected cleanly with `400 VALIDATION_ERROR`.
- **Actual Result**: Passes Zod (`personNameSchema` `max(100)`, `citySchema` `max(80)`) and crashes PostgreSQL (`varchar(80)` / `varchar(60)`) with SQLSTATE `22001` -> **`HTTP 500 Internal Server Error`**.
- **Evidence**: `REPRODUCED` (`cbLongNameStatus: 500`, `cbLongCityStatus: 500`, `partnerLongNameStatus: 500`, `grievanceLongNameStatus: 500`).
- **Business Impact**: Legitimate long Indian names/compound city names crash form submission with a generic 500 error and trigger false server error alerts.
- **Recommended Fix**: Add a safe `ALTER TABLE ... ALTER COLUMN TYPE varchar(100)` / `varchar(80)` migration (instant metadata-only operation in PostgreSQL) OR tighten Zod `.max(80)` / `.max(60)`.
- **Owner Approval Required**: No.

---

### `DEF-006` — Credit Cards Journey Always Returns `0` Offers and `"₹0"` Eligibility

- **Severity**: **P1 (High)**
- **Module**: Business Workflow / Offer Engine / Admin Rate Cards
- **File & Line**: `packages/shared/src/finance.ts:13`, `packages/shared/src/offers.ts:69-72`, `apps/backend/src/modules/public/offers.service.ts:129`, `apps/backend/src/modules/admin/routes.ts:474`, `apps/frontend/src/app/admin/(panel)/rate-cards/page.tsx:210`
- **Reproduction Steps**: Insert an active `credit-cards` rate card, navigate `/apply?product=credit-cards`, enter `₹1,00,000` amount and `₹80,000` salary, verify OTP, and view Step 3 (`Offers`).
- **Expected Result**: Matching credit card offers displayed (or Credit Cards cleanly routed to a dedicated flow).
- **Actual Result**: `StepLoan` sets `tenureMonths: 0` for `credit-cards`; `maxPrincipal(budget, midRate, 0)` returns `0`; every card fails `input.amount > cap`; UI displays `"No instant match for ₹1,00,000 yet — On your income, lenders usually approve up to about ₹0"`. Admin UI/API also forbids `minTenure: 0`.
- **Evidence**: `REPRODUCED` (`offersCount: 0`, `maxEligible: 0`, screenshot `defect-credit-cards-zero-offers.png`).
- **Business Impact**: 100% conversion failure on the advertised Credit Cards vertical (linked directly in top navigation).
- **Recommended Fix**: Handle `product.kind === 'card'` (`tenureMonths === 0`) in `matchOffers()` using income/age/credit-limit multiples instead of amortizing EMI `maxPrincipal`, or hide Credit Cards from `/apply` until card matching is approved.
- **Owner Approval Required**: **Yes** (approve card eligibility formula vs pausing Credit Cards).

---

### `DEF-007` — Canonical Domain Inversion (`https://deepfinserv.in` vs Required `https://www.deepfinserv.in`)

- **Severity**: **P1 (High)**
- **Module**: SEO / Nginx / CI-CD
- **File & Line**: `infra/nginx/dkfinance.conf:15,20-26`, `infra/nginx/prod-https.conf.template:17,20-28`, `.github/workflows/deploy.yml:24`, `.env.example:10,14`, `apps/frontend/src/lib/site.ts:11`
- **Reproduction Steps**: Inspect Nginx `server_name` redirect blocks and `deploy.yml` `NEXT_PUBLIC_SITE_URL`.
- **Expected Result**: `https://deepfinserv.in` `301`-redirects to `https://www.deepfinserv.in`, and all build/runtime URLs emit `https://www.deepfinserv.in`.
- **Actual Result**: Nginx `301`-redirects `www.deepfinserv.in` -> `https://deepfinserv.in` (apex), and `deploy.yml` builds Next.js with `NEXT_PUBLIC_SITE_URL: https://deepfinserv.in`.
- **Evidence**: `CODE-AUDIT` across 5 files.
- **Business Impact**: Severe SEO canonical split, redirect mismatch with marketing campaigns, and CORS origin rejection if browser hits `www` while `CORS_ORIGINS` is apex.
- **Recommended Fix**: Update Nginx templates to `301`-redirect apex `deepfinserv.in` -> `https://www.deepfinserv.in$request_uri`, and set `NEXT_PUBLIC_SITE_URL`, `SITE_URL`, and `CORS_ORIGINS` to `https://www.deepfinserv.in`.
- **Owner Approval Required**: **Yes** (confirm DNS records & TLS SAN certificate).

---

### `DEF-008` — Public Legal Draft Banners & Unconfigured Corporate / Grievance Officer Identity While Indexing Enabled

- **Severity**: **P1 (High)**
- **Module**: Legal / Compliance / Frontend / CI-CD
- **File & Line**: `apps/frontend/src/app/(site)/privacy/page.tsx:31`, `terms/page.tsx:28`, `components/content/ProsePage.tsx:62-68`, `lib/site.ts:14-27`, `.github/workflows/deploy.yml:25`
- **Reproduction Steps**: Open `/privacy`, `/terms`, `/about`, and `/grievance` on a production build.
- **Expected Result**: Counsel-approved policies without draft warnings, and full statutory CIN, registered address, and RBI Grievance Redressal Officer contact details.
- **Actual Result**: `/privacy` and `/terms` display `"Draft for legal review. Replace with text approved by your counsel before launch."`; Officer/company fields show `"Published on appointment"`, while `deploy.yml` sets `NEXT_PUBLIC_ALLOW_INDEXING: 'true'`.
- **Evidence**: `REPRODUCED` (`privacyHasDraftBanner: true`, screenshot `defect-privacy-legal-draft-banner.png`).
- **Business Impact**: Legal/RBI Digital Lending Guidelines non-compliance and severe brand trust damage if indexed publicly.
- **Recommended Fix**: Obtain legal sign-off, supply production `NEXT_PUBLIC_COMPANY_*` / `NEXT_PUBLIC_GRIEVANCE_*` env vars, remove `draft` prop, and keep `NEXT_PUBLIC_ALLOW_INDEXING=false` until approved.
- **Owner Approval Required**: **Yes** (mandatory legal & company identity sign-off).

---

### `DEF-009` — Unbacked Customer-Facing Claims (Emails, Advisor SMS & Free Credit Reports)

- **Severity**: **P1 (High)**
- **Module**: Frontend Copy / Business Integrity
- **File & Line**: `apps/frontend/src/components/apply/StepDone.tsx:38`, `components/forms/PartnerForm.tsx:51-52`, `components/forms/CallbackForm.tsx:61-62`, `components/home/Hero.tsx:16`, `lib/page-content.ts:138`, `app/(site)/credit-score/page.tsx:88-99`
- **Reproduction Steps**: Complete `/apply`, `/partner`, and `/contact`, and inspect `/` + `/credit-score` against backend services.
- **Expected Result**: UI only promises notifications and features actually implemented and active.
- **Actual Result**: `StepDone` claims email confirmation sent; `PartnerForm` claims `"We've emailed the partner agreement"`; `CallbackForm` claims `"texted an advisor"`; `Hero` claims `"Free credit report with every application"` while zero email/advisor-SMS services exist and `BUREAU_PROVIDER=none`.
- **Evidence**: `REPRODUCED` in browser + `CODE-AUDIT` (`package.json` has zero SMTP/SES/SMS advisor integrations).
- **Business Impact**: Customer confusion, support escalations ("I never received my agreement/credit report"), and misleading financial advertising risk.
- **Recommended Fix**: Replace copy with honest operational confirmation ("Saved under reference X — our team will call you on your verified mobile") until email/bureau integrations are live.
- **Owner Approval Required**: **Yes** (copy & product scope sign-off).

---

### `DEF-010` — Ungated Production Deploy Workflow & Pre-Healthcheck Traffic Cutover Without Rollback

- **Severity**: **P1 (High)**
- **Module**: DevOps / CI-CD
- **File & Line**: `.github/workflows/deploy.yml:3-10,13-75`, `infra/scripts/deploy.sh:17-36`
- **Reproduction Steps**: Inspect `deploy.yml` triggers/steps and `deploy.sh` execution sequence.
- **Expected Result**: Production deploy blocked unless full `ci.yml` quality/security checks pass and owner approves; new release health-checked on staging port before switching symlink, with automatic rollback on failure.
- **Actual Result**: `deploy.yml` builds and deploys directly on `v*` tag or manual trigger without running tests/typecheck/lint/audit; `deploy.sh` runs DB migrations and flips `/srv/dkfinance/current` + `pm2 startOrReload` **before** `curl` health checks, with no rollback on failure.
- **Evidence**: `CODE-AUDIT`.
- **Business Impact**: Broken or vulnerable builds can be deployed directly to production EC2/RDS and cause live outages.
- **Recommended Fix**: Add pre-deploy test/typecheck/lint/audit job (`needs: [ci]`) to `deploy.yml`, enforce GitHub `production` required reviewers, take RDS snapshot prior to migrations, and auto-revert `/srv/dkfinance/current` if health checks fail.
- **Owner Approval Required**: **Yes** (GitHub Environment reviewer configuration).

---

### `DEF-011` — Critical & High `cross-spawn` Dependency Vulnerabilities (`pnpm audit` Failure)

- **Severity**: **P1 (High)**
- **Module**: Security / Dependencies
- **File & Line**: `pnpm-lock.yaml` (`apps/backend > argon2@0.41.1 > cross-env@7.0.3 > cross-spawn@7.0.3`; `apps/frontend > eslint-config-next > minimatch@9.0.5`)
- **Reproduction Steps**: Run `pnpm audit`.
- **Expected Result**: `0` Critical/High vulnerabilities (`exit 0`).
- **Actual Result**: Exits `1` with **4 vulnerabilities**: `1 Critical` (`GHSA-ghv9-86vm-4v8m`), `1 High` (`GHSA-m6qr-m48x-3xhh` in `cross-spawn <7.0.5`), and `2 Moderate` (`minimatch` `GHSA-g3hv-75wg-m249`, `GHSA-c859-jr93-m5j4`).
- **Evidence**: `CLI-AUDIT` (`pnpm audit` exit code `1`).
- **Business Impact**: Supply-chain vulnerability exposure and failing security gate.
- **Recommended Fix**: Add `pnpm.overrides` in root `package.json` (`"cross-spawn": ">=7.0.6"`, `"minimatch": ">=9.0.7"`) and run `pnpm install`.
- **Owner Approval Required**: No.

---

### `DEF-012` — Staff Login Account-Lockout Password-Verification Oracle

- **Severity**: **P1 (High)**
- **Module**: Security / Staff Authentication
- **File & Line**: `apps/backend/src/modules/admin/auth.ts:32-52`
- **Reproduction Steps**: Trigger 5 failed logins for a staff user to set `locked_until` (`+15m`). While locked, submit (a) an incorrect password and (b) the correct password to `POST /api/v1/admin/auth/login`.
- **Expected Result**: Both requests immediately return `423 ACCOUNT_LOCKED` without revealing whether the candidate password matched.
- **Actual Result**: Incorrect password returns `401 INVALID_CREDENTIALS` whereas the **correct** password returns `423 ACCOUNT_LOCKED` (`argon2.verify` runs before `locked_until` check). Also resets `failed_logins: 0` on lock.
- **Evidence**: `REPRODUCED` (`lockedWrongPwStatus: 401`, `lockedRightPwStatus: 423`, `oracleConfirmed: true`).
- **Business Impact**: Defeats the 5-attempt brute-force lockout completely—an attacker can continue guessing passwords throughout the lockout window and detect the exact moment they hit the valid password via `HTTP 423`.
- **Recommended Fix**: Check `user?.locked_until > Date.now()` **before** returning credential validity (after constant-time dummy verification) so locked accounts always return `423`.
- **Owner Approval Required**: No.

---

### `DEF-013` — Uncommitted 126-File Working Tree & Staging Incident Identifiers in Historical QA Docs

- **Severity**: **P1 (High)**
- **Module**: Git Hygiene / Security / Privacy
- **File & Line**: `docs/qa/STEP_02B_STAGING_DATA_INCIDENT_REPORT.md`, `docs/qa/QA_MASTER_PLAN.md:56`, `docs/qa/STEP_02A_PRETTIER_CI_FIX_REPORT.md:119`, plus untracked `006–008` migrations & `db-guard.ts`
- **Reproduction Steps**: Inspect `git status` and scan `docs/qa/` for UUIDs, hash prefixes, and RDS endpoint fragments.
- **Expected Result**: Clean, committed release branch with zero real environment host fragments or incident record identifiers in tracked docs.
- **Actual Result**: 126+ modified/untracked entries in working tree; `STEP_02B` contains staging incident UUIDs/hash prefixes/SQL and `QA_MASTER_PLAN` / `STEP_02A` contain partial RDS hostnames.
- **Evidence**: `CODE-AUDIT` _(identifiers intentionally excluded from this report per Safety Rule #13)_.
- **Business Impact**: Risk of accidentally committing sensitive staging incident metadata to Git or deploying from an unversioned tree.
- **Recommended Fix**: Redact/anonymize `STEP_02B`, `STEP_02A`, and `QA_MASTER_PLAN` before committing the SEO/CMS and DB-guard work in structured commits.
- **Owner Approval Required**: **Yes** (approve git commit split & redaction).

---

### `DEF-014` — Raw HTML Markup Displayed as Literal Text in Published SEO Landing FAQs

- **Severity**: **P1 (High)**
- **Module**: Frontend / SEO Landing Pages
- **File & Line**: `apps/frontend/src/components/ui/FaqList.tsx:25`, `apps/frontend/src/app/(site)/[product]/[[...location]]/page.tsx:129`, `apps/frontend/src/components/seo/LandingEditor.tsx:1014`
- **Reproduction Steps**: Publish an SEO landing page with formatted FAQ answers (`<p>`, `<strong>`, `<a>`) and expand the FAQ item on `/{product}/{state}/{city}`.
- **Expected Result**: Formatted rich text (matching `LandingEditor` preview) rendered safely after strict HTML sanitization (`DEF-001`).
- **Actual Result**: `<FaqList>` renders `{x.a}` as escaped JSX text, visibly printing `<p>Offers are ranked by <strong>lowest APR</strong>...</p>`.
- **Evidence**: `REPRODUCED` (`faqRawHtmlVisible: true`, screenshot `defect-seo-landing-faq-raw-html.png`).
- **Business Impact**: Visibly broken public landing pages across city/state SEO campaigns.
- **Recommended Fix**: After fixing `DEF-001` with a strict allowlist sanitizer, either render sanitized HTML in a dedicated FAQ rich-text prop or strip HTML tags on FAQ save and enforce plain text consistently in both editor and frontend.
- **Owner Approval Required**: No.

---

## 3. Detailed Defect Specifications — P2 (Medium: `DEF-015` – `DEF-036`)

| ID            | Module                | Exact File & Line                                                                                                                                              | Defect Summary, Reproduction, Impact & Fix                                                                                                                                                                                                                                                                                                                                                                                                                    |   Evidence   | Approval? |
| :------------ | :-------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :----------: | :-------: |
| **`DEF-015`** | Security / RBAC       | `apps/backend/src/modules/admin/routes.ts:400, 549`                                                                                                            | **Missing `requireAdmin` on `GET /admin/lenders` & `GET /admin/rate-cards`**: `agent` receives `HTTP 200` with inactive/sample lenders and underwriting floors (`min_income`, `min_age`), contradicting UI nav restrictions. **Fix**: Add `requireAdmin` middleware to both routes.                                                                                                                                                                           | `REPRODUCED` |    No     |
| **`DEF-016`** | Security / Audit      | `apps/backend/src/modules/admin/auth.ts:44-52, 99-107`; `modules/seo/*.ts`                                                                                     | **Incomplete `audit_log` Coverage**: Failed logins, account lockouts, logouts, and SEO product/location/blog deletions never write to `audit_log`. **Fix**: Call `audit()` on auth failures/lockouts/logouts and destructive SEO actions.                                                                                                                                                                                                                     | `REPRODUCED` |    No     |
| **`DEF-017`** | Security / OTP        | `apps/backend/src/modules/public/otp.service.ts:28-55, 67-93`                                                                                                  | **OTP Verify Replay & Pre-Delivery Quota Burn**: `POST /otp/verify` leaves `consumed_at = null` until `/leads`, allowing multiple bearer tokens (`[200, 200]`); `sendOtp()` inserts challenge before `deliver()`, burning 3/15m quota if SMS fails, without row locking. **Fix**: Mark verified/single-use jti in `otp_challenges` inside `FOR UPDATE` transaction and rollback on `deliver()` failure.                                                       | `REPRODUCED` |    No     |
| **`DEF-018`** | Security / Rate Limit | `apps/backend/src/middleware/rate-limit.ts:6-41`, `infra/pm2/ecosystem.config.cjs:25`, `infra/nginx/dkfinance.conf:48-67`                                      | **Per-Process `MemoryStore` & Missing Nginx Login Limit**: PM2 2-worker cluster doubles effective rate limits; `NODE_ENV=test` skips all limiters; Nginx lacks `limit_req` on `/api/v1/admin/auth/login`. **Fix**: Add Nginx `login_zone` (`5r/m`) and back `express-rate-limit` with PostgreSQL/Redis store (plus dedicated limiter unit tests).                                                                                                             | `REPRODUCED` |    No     |
| **`DEF-019`** | Security / CSRF       | `apps/backend/src/app.ts:25-35`, `modules/admin/auth.ts:17-25`                                                                                                 | **No CSRF `Origin`/`Host` Check on State-Mutating Routes**: Relies solely on `SameSite=Strict` cookies (vulnerable if sibling subdomain XSS occurs). **Fix**: Add middleware rejecting state-mutating (`POST`/`PUT`/`PATCH`/`DELETE`) cookie-authenticated requests whose `Origin` is missing or not in `env.CORS_ORIGINS`.                                                                                                                                   | `CODE-AUDIT` |    No     |
| **`DEF-020`** | Privacy / Consent     | `apps/backend/src/database/migrations/002_customers.ts:28,39`, `StepVerify.tsx:100`, `privacy/page.tsx:58`                                                     | **Missing Optional Marketing Consent & Consent Withdrawal Flow**: `consent_purpose` `'marketing'` and `consents.withdrawn_at` are unused; `StepVerify` bundles partner sharing into OTP contact consent; users have no way to withdraw consent. **Fix**: Decouple contact vs lender-sharing/marketing checkboxes and add a verified consent-withdrawal endpoint/admin action.                                                                                 | `CODE-AUDIT` |  **Yes**  |
| **`DEF-021`** | Database / SEO        | `apps/backend/src/database/migrations/008_seo_landings.ts:21,68`, `modules/seo/landings.ts:551-587`                                                            | **Duplicate State Slugs & Duplicate Published SEO Pages**: `UNIQUE(type, parent_id, slug)` allows duplicate states (`parent_id IS NULL` -> `[201, 201]`); `bulk-status` allows publishing two drafts for the same `(product_id, state_id, city_id)`. **Fix**: Add partial unique index on `seo_locations(slug) WHERE type='state'` and partial unique index on `seo_landing_pages(...) WHERE status='published'` + wrap `bulk-status` in `db.transaction()`.  | `REPRODUCED` |    No     |
| **`DEF-022`** | Database / Validation | `apps/backend/src/modules/admin/routes.ts:469-530`, `001_core.ts:63-91`                                                                                        | **Inverted Rate-Card Dates & Missing DB `CHECK` Constraints**: `POST /admin/rate-cards` accepts `effectiveTo` (`2026-01-01`) < `effectiveFrom` (`2026-12-01`) with `201`; `rate_cards` lacks `CHECK (min_rate <= max_rate)`, etc. **Fix**: Add Zod `.refine()` + PostgreSQL `CHECK` constraints.                                                                                                                                                              | `REPRODUCED` |    No     |
| **`DEF-023`** | Backend / DB Safety   | `apps/backend/src/modules/admin/audit.ts:13`, `routes.ts:189,280,359`                                                                                          | **Read-Only DB Session Crashes Admin GET Routes (`HTTP 500`)**: `--readonly-db` (`25006`) fails when `GET /admin/leads/:id`, `/queues/:queue`, or `/leads.csv` calls `audit()`. **Fix**: Detect read-only mode (or catch SQLSTATE `25006` on read-audit actions and log to structured Pino security log).                                                                                                                                                     | `REPRODUCED` |    No     |
| **`DEF-024`** | Frontend / Routing    | `apps/frontend/src/app/(site)/[product]/[[...location]]/page.tsx:58,60,106`                                                                                    | **Custom SEO Product Broken `/loans/<slug>` Link (`ERR_TOO_MANY_REDIRECTS` & `404`) + 404 State Breadcrumb**: `/gold-loan/maharashtra` links to `/loans/gold-loan` (`404` + RSC prefetch redirect loop); city pages link to `/${product}/${state}` even when state page is unpublished (`404`). **Fix**: Guard `/loans/${slug}` with `isProductSlug(slug)` (fallback `/loans`) and check whether parent state landing is published before linking breadcrumb. | `REPRODUCED` |    No     |
| **`DEF-025`** | Frontend / CMS        | `apps/frontend/src/app/(site)/lending-partners/page.tsx:48-51`, `app/globals.css`                                                                              | **CMS Body Hides Regulated Lender Directory + Missing `.prose-dk` CSS**: Publishing CMS markdown on `/lending-partners` replaces `<PartnerDirectory />`; `.prose-dk` used in 5 components has no stylesheet rules. **Fix**: Render CMS intro above `<PartnerDirectory />` (never replacing it) and define `.prose-dk` typography styles in `globals.css`.                                                                                                     | `CODE-AUDIT` |    No     |
| **`DEF-026`** | Business Logic        | `packages/shared/src/validation.ts:60-63`, `catalogue.ts:261,313,365`                                                                                          | **Global `dobSchema` (`21–65`) Contradicts Product Eligibility (`18–70`)**: Blocks 18–20 yr Education/LAS applicants and 66–70 yr LAP applicants advertised on product pages. **Fix**: Widen `dobSchema` to `18–70` and enforce per-product/rate-card `min_age`/`max_age` in `matchOffers()` and `POST /applications`.                                                                                                                                        | `CODE-AUDIT` |  **Yes**  |
| **`DEF-027`** | UI/UX / Portals       | `apps/frontend/src/app/admin/(panel)/layout.tsx:61-68`, `seo/(panel)/layout.tsx:126-133`                                                                       | **Hidden Logout Controls**: Admin mobile (`390×844`) hides `"Sign out"` (`hidden md:flex`); SEO desktop collapsed sidebar hides `"Log out"`. **Fix**: Keep icon/compact logout button visible in mobile header and collapsed sidebar rail.                                                                                                                                                                                                                    | `REPRODUCED` |    No     |
| **`DEF-028`** | SEO / Social Cards    | `apps/backend/src/modules/seo/routes.ts:44-62`, `public/routes.ts:122`, `frontend/src/lib/page-seo.ts:34-47`, `lib/seo.ts:42-46`, `blog/[slug]/page.tsx:43-50` | **`og:image` & `twitter:image` Dropped Across All 28 Public Routes**: `page_seo` lacks `og_image`, `blog/[slug]` ignores `post.ogImage`/`coverUrl`, `lib/seo.ts` omits `twitter.images`, and no default OG image exists. **Fix**: Persist `og_image` in `page_seo`, wire `blog/[slug]` + default `/og-default.png`, and populate `twitter.images`.                                                                                                            | `REPRODUCED` |    No     |
| **`DEF-029`** | SEO / Sitemap & Blog  | `apps/frontend/src/app/sitemap.ts:16-42`, `lib/blogs.ts:20-27`                                                                                                 | **`sitemap.xml` Includes `noindex` Pages, Uses `new Date()`, Truncates Blogs at 20 & Drops Dynamic Routes When Offline**: **Fix**: Filter out `noindex` pages in `sitemap.ts`, use DB `updated_at`, add `revalidate = 300`, paginate `/blog`, and require running API during production `next build`.                                                                                                                                                         | `REPRODUCED` |    No     |
| **`DEF-030`** | Privacy / Analytics   | `apps/frontend/src/lib/analytics.ts:25-29`, `Analytics.tsx:19-40`                                                                                              | **Pre-Consent `dataLayer` Event Buffering**: `track()` pushes funnel events to `window.dataLayer` before `hasAnalyticsConsent()` is true, replaying them if user later accepts cookies. **Fix**: Add `if (!hasAnalyticsConsent()) return;` at top of `track()`.                                                                                                                                                                                               | `CODE-AUDIT` |    No     |
| **`DEF-031`** | Frontend Resilience   | `apps/frontend/src/app/` _(missing files)_                                                                                                                     | **Missing `error.tsx`, `global-error.tsx` & `loading.tsx` Boundaries**: Zero App Router error/loading boundaries exist across public, `/admin`, or `/seo` segments. **Fix**: Add branded `error.tsx`, `global-error.tsx`, and route-group `loading.tsx` skeletons.                                                                                                                                                                                            | `CODE-AUDIT` |    No     |
| **`DEF-032`** | Performance / API     | `apps/backend/src/modules/admin/routes.ts:228-281`                                                                                                             | **Synchronous 10,000-Row Buffer & AES-GCM Decryption in `/admin/leads.csv`**: Ignores `page` param and decrypts up to 10,000 rows synchronously on the main thread. **Fix**: Stream rows with Knex `.stream()` and chunked `res.write()`.                                                                                                                                                                                                                     | `CODE-AUDIT` |    No     |
| **`DEF-033`** | DevOps / Docker       | `infra/docker/backend.Dockerfile:23,27`, `docker-compose.prod.yml:71`                                                                                          | **Unchecksummed RDS CA Download, Hardcoded `DATABASE_CA_FILE` & Unpinned `certbot:latest` + Missing Healthchecks**: **Fix**: Verify RDS CA bundle SHA-256 via `curl + sha256sum`, make `DATABASE_CA_FILE` optional in `docker-compose.yml`, pin `certbot/certbot:v3.1.0`, and add `healthcheck:` blocks.                                                                                                                                                      | `CODE-AUDIT` |    No     |
| **`DEF-034`** | DevOps / Runtime      | `infra/scripts/fetch-env.sh:9-11`, `infra/pm2/ecosystem.config.cjs:31-39`, Host Node `v20.20.0`                                                                | **Unquoted SSM `.env` Values, Single-Instance `dk-web` & Workstation Node `v20`**: `#` or spaces in SSM secrets corrupt `.env`; `dk-web` fork mode drops requests on reload; host Node is `<22`. **Fix**: JSON-quote values in `fetch-env.sh`, run standalone `server.js` with health-checked reload, and upgrade dev host to Node 22 LTS.                                                                                                                    | `CODE-AUDIT` |    No     |
| **`DEF-035`** | Accessibility         | `StepVerify.tsx:95`, `SiteHeader.tsx:84`, `seo/(panel)/layout.tsx:73`, `LoanMatcher.tsx:51`, `StepOffers.tsx:54`, `seo/(panel)/pages/page.tsx:237`             | **WCAG 2.1 AA Interactive Controls**: `<Link>` inside `<label>`, mobile drawers missing focus trap/`Escape`/`aria-modal`, `radiogroup` missing Arrow-key roving `tabIndex`, unlabelled table checkboxes & empty `<th>`. **Fix**: Decouple link from `<label>`, add dialog focus trap + keyboard roving radio helper + `aria-label`s.                                                                                                                          | `CODE-AUDIT` |    No     |
| **`DEF-036`** | Accessibility         | `apps/frontend/src/app/globals.css:15,19,21`, `components/ui/Field.tsx:13-27`, `StepDetails.tsx:154`                                                           | **WCAG 2.1 AA Contrast (`4.27:1` & `4.07:1`) & Form `aria-describedby` / `aria-invalid` Gaps**: `#6a7090` on `#f3f5fb` (`4.27:1`) and `#b26b00` on `#fff3dc` (`4.07:1`) fail `4.5:1`; `Field.tsx` nests hints/errors inside `<label>`. **Fix**: Darken `--color-muted` to `#5c6282` and `--color-warn` to `#945700`; wire `aria-describedby` and `aria-invalid`.                                                                                              | `CODE-AUDIT` |    No     |

---

## 4. Detailed Defect Specifications — P3 (Low: `DEF-037` – `DEF-051`) & P4 (Informational: `DEF-052` – `DEF-056`)

| ID            | Sev | Module           | Exact File & Line                                                                                  | Summary & Recommended Fix                                                                                                                                                                                                                                      |   Evidence   | Approval? |
| :------------ | :-: | :--------------- | :------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------: | :-------: |
| **`DEF-037`** | P3  | Backend API      | `public/routes.ts:246`, `seo/routes.ts:391`, `seo/landings.ts:457,269`                             | Dead/legacy endpoints (`POST /credit-score/requests`, `PUT /seo/pages` bypassing workflow, `PUT /seo/locations/:id` leaving child `seo_landing_pages.path` stale) + inconsistent error shapes (`{error, field}` vs `{error, code}`). Standardize or deprecate. | `CODE-AUDIT` |    No     |
| **`DEF-038`** | P3  | Performance      | `admin/routes.ts:74-101`, `seo/landings.ts:624-662`, `public/routes.ts:110`                        | 8 sequential/separate counts in `/admin/overview`, up to 1,500 sequential SQL queries in `bulk-generate`, and missing `Cache-Control` on public read APIs. Batch SQL and add short `Cache-Control`.                                                            | `CODE-AUDIT` |    No     |
| **`DEF-039`** | P3  | Database         | `004_requests.ts:52`, `003_leads.ts`, `005_admin.ts`, `offers.service.ts:91`, `docs/database.md`   | Missing indexes on `grievances(customer_id)`, `leads(created_at)`, `audit_log(actor_staff_id, created_at)`; no `updated_at` triggers; `offer_snapshots` insert outside transaction; `docs/database.md` lists 17 instead of 26 tables.                          | `CODE-AUDIT` |    No     |
| **`DEF-040`** | P3  | Security / Infra | `app.ts:25`, `infra/nginx/dkfinance.conf:43,69-72`, `seo/landings.ts:696`                          | Nginx `location /_next/static/` drops security headers due to `add_header` inheritance and duplicates HSTS; Express `helmet` disables CSP; `/seo/media` writes to ephemeral local disk without magic-byte check.                                               | `CODE-AUDIT` |    No     |
| **`DEF-041`** | P3  | SEO              | `catalogue.ts`, `admin/layout.tsx`, `seo/layout.tsx`, `lib/markdown.ts:54`, `sanitize-html.ts:102` | 5 product `<title>` tags >60 chars (`62–70`), 16 meta descriptions <120 chars, double `\| DeepFinServ \| DeepFinServ` portal titles, `# ` markdown -> duplicate `<h1>`, and typeless JSON-LD `{ "@context": "https://schema.org" }`.                           | `REPRODUCED` |    No     |
| **`DEF-042`** | P3  | UI / Brand       | `StepDone.tsx:56-60`, `CallbackForm.tsx:99`, `LoanMatcher.tsx:46`                                  | Legacy `"DK"` monogram avatar on completion screen, `"2 working hours"` vs `"4 business hours"` SLA mismatch, and hardcoded `10.25%` rate in `LoanMatcher`.                                                                                                    | `CODE-AUDIT` |    No     |
| **`DEF-043`** | P3  | Performance      | `blog/[slug]/page.tsx:74`, `[product]/[[...location]]/page.tsx:96`, `apps/frontend/package.json:9` | Raw `<img>` without `width`/`height` or `alt` (`blog/[slug]`), missing `React.cache()` wrapper on SSR fetchers, and `next start` warning under `output: 'standalone'`.                                                                                         | `REPRODUCED` |    No     |
| **`DEF-044`** | P3  | QA / Tooling     | `apps/backend/package.json`, `packages/shared/package.json`                                        | No ESLint config for `@dk/backend` or `@dk/shared`, no `@vitest/coverage-v8` code coverage instrumentation, and no Playwright E2E specs for `/admin` or `/seo` UIs.                                                                                            | `CODE-AUDIT` |    No     |
| **`DEF-045`** | P3  | Bureau Prep      | `apps/backend/src/modules/public/bureau.provider.ts:17-37`                                         | Bureau interface lacks `AbortSignal` timeout, circuit breaker, idempotency key, and bureau-pull audit table ahead of future provider activation.                                                                                                               | `CODE-AUDIT` |    No     |
| **`DEF-046`** | P3  | DevOps / Ops     | `apps/backend/src/app.ts:43`, `infra/`                                                             | No automated pre-deploy RDS snapshot check, `/uploads/seo` S3 storage/backup, log shipping (`pm2-logrotate`/CloudWatch), or error alerting (Sentry).                                                                                                           | `CODE-AUDIT` |    No     |
| **`DEF-047`** | P3  | Security         | `apps/backend/src/lib/crypto.ts:18-45`                                                             | `encrypt()` ciphertext lacks key-version prefix (`v1:`), requiring full-table downtime re-encryption during future `DATA_ENCRYPTION_KEY` rotation.                                                                                                             | `CODE-AUDIT` |    No     |
| **`DEF-048`** | P3  | Repo Hygiene     | `tools-svg.py`, `postgres.log`                                                                     | Root directory contains leftover untracked `tools-svg.py` script and local `postgres.log`. Clean up or move scripts under `infra/`/`scripts/`.                                                                                                                 | `CODE-AUDIT` |    No     |
| **`DEF-049`** | P3  | SEO              | `apps/frontend/src/app/sitemap.ts:6-14`                                                            | Static `/credit-score` route omitted from `STATIC_PATHS` in `sitemap.ts`. Include once `/credit-score` status/copy is finalized.                                                                                                                               | `CODE-AUDIT` |    No     |
| **`DEF-050`** | P3  | Backend API      | `admin/routes.ts:107,298`, `seo/routes.ts:144`                                                     | Admin queues/leads lack date-range filtering & configurable sort columns; `GET /seo/blogs` is unpaginated.                                                                                                                                                     | `CODE-AUDIT` |    No     |
| **`DEF-051`** | P3  | Database         | `apps/backend/src/database/migrations/007_cms_workflow.ts:76-89`                                   | `down()` leaves `'seo_manager'` in `staff_role` enum (standard PostgreSQL enum limitation; `up()` safely uses `IF NOT EXISTS`). Document in `docs/database.md`.                                                                                                | `CODE-AUDIT` |    No     |
| **`DEF-052`** | P4  | Frontend         | `apps/frontend/src/components/calculators/Calculator.tsx:165`                                      | Add `key={tool}` on `<Calculator key={tool} tool={tool} />` in `calculators/[tool]/page.tsx:116` for defensive state reset if layout routing changes.                                                                                                          | `CODE-AUDIT` |    No     |
| **`DEF-053`** | P4  | Security         | `apps/backend/src/modules/admin/auth.ts:8,17`                                                      | Consider `__Host-dk_staff` cookie name (`Path=/; Secure; HttpOnly; SameSite=Strict`) in HTTPS production to harden against subdomain cookie injection.                                                                                                         | `CODE-AUDIT` |    No     |
| **`DEF-054`** | P4  | SEO              | `apps/frontend/src/app/seo/(panel)/page.tsx`                                                       | Optional Google Search Console / IndexNow integration (`"Not connected"` card on `/seo` dashboard) remains future roadmap enhancement.                                                                                                                         | `REPRODUCED` |    No     |
| **`DEF-055`** | P4  | Performance      | `apps/frontend/src/components/seo/LandingEditor.tsx`                                               | Dynamically import heavy `LandingEditor` tabs (`135 KB` chunk) via `next/dynamic` for faster initial `/seo` load.                                                                                                                                              | `CLI-AUDIT`  |    No     |
| **`DEF-056`** | P4  | Database         | `002_customers.ts`, `003_leads.ts`, `005_admin.ts`                                                 | Schedule periodic archival/TTL cleanup for expired `otp_challenges` and aged `offer_snapshots` as volume grows.                                                                                                                                                | `CODE-AUDIT` |    No     |
