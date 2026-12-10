# DeepFinServ — Architecture Audit Report

**Date:** 2026-12-03  
**Scope:** Complete inspection of `apps/frontend`, `apps/backend`, `packages/shared`, `infra/`, `.github/workflows/`, and root workspace configuration.  
**Status:** Baseline audit completed prior to structural or code modifications.

---

## 1. Repository & Stack Reality vs. Expected Architecture

| Dimension               | Expected / Prompt Assumption                       | Actual Implementation Inspected                                                                                                                                            | Audit Note                                                                                                                                                                                                   |
| ----------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Repository topology     | Separate frontend and backend repositories         | Single `pnpm` monorepo (`pnpm@10.28.0`) containing `apps/frontend`, `apps/backend`, `packages/shared`                                                                      | Apps remain runtime-decoupled (`apps/frontend` communicates strictly via HTTP `/api/v1`; zero direct DB access from frontend). Package separation and separate Docker builds preserve deployment decoupling. |
| Frontend stack          | Next.js, TS, Tailwind CSS, `shadcn/ui`, App Router | Next.js `16.4.6` App Router, React `19.3.1`, TypeScript `5.9.3`, Tailwind CSS v4 (`@tailwindcss/postcss`), custom UI components (`lucide-react`, `react-hook-form`, `zod`) | `shadcn/ui` is **not** installed; bespoke CSS design tokens and utility classes in `apps/frontend/src/app/globals.css` are used instead.                                                                     |
| Backend stack           | Node.js, Express, TS, PostgreSQL, Knex, Zod        | Express `5.3.0`, Knex `3.3.0`, `pg` `8.23.1`, `argon2`, `helmet`, `pino`, Zod `4.6.7`, `tsup`                                                                              | Matches expected stack; Prisma is not used.                                                                                                                                                                  |
| Node runtime            | Node `>=22` (`package.json` engines + Dockerfiles) | Local workstation runs Node `v20.20.0`                                                                                                                                     | Causes `Unsupported engine` warnings in pnpm; `node:22-bookworm-slim` is used in Docker and `node-version: 22` in CI.                                                                                        |
| Package lockfiles       | Single lockfile                                    | Both `pnpm-lock.yaml` AND `package-lock.json` exist in root                                                                                                                | `package-lock.json` is an unintended npm artifact in a pnpm workspace.                                                                                                                                       |
| Stranded root artifacts | Clean root                                         | `tools-svg.py` (contains hardcoded `/home/claude/...` paths) and `postgres.log` in repo root                                                                               | Leftover development/design scripts/logs tracked in workspace root.                                                                                                                                          |

---

## 2. Module & File Architecture Overview

### 2.1 `packages/shared` (`@dk/shared`)

- `src/catalogue.ts`: 9 loan/credit products (`personal-loan`, `home-loan`, `business-loan`, `loan-against-property`, `loan-against-securities`, `education-loan`, `car-loan`, `balance-transfer`, `credit-cards`) with tenure/amount/rate defaults and FAQs.
- `src/finance.ts`: `emi()`, `totalInterest()`, `eligibility()` (FOIR-based indicative calculation).
- `src/offers.ts`: Deterministic lender offer ranking rule (APR-first, tie-break fee, processing fee calculation).
- `src/validation.ts`: Shared Zod schemas (`mobileSchema`, `panSchema`, `dobSchema`, `pincodeSchema`, `rupeesSchema`, `loanRequestSchema`, `applicationSchema`, `scoreRequestSchema`, `callbackSchema`, `partnerSchema`, `grievanceSchema`).
- `src/api.ts`: Shared API response & DTO types.
- `src/page-content.ts`: Editable marketing page registry (11 paths), default sections/FAQs/SEO helpers.
- `src/landing-page.ts`: Product × location landing-page DTOs, Zod schemas, path builder, and soft SEO length hints.

### 2.2 `apps/backend` (`@dk/backend`)

- **Entry & Middleware:** `src/server.ts`, `src/app.ts`, `src/config/env.ts`, `src/config/logger.ts`, `src/middlewares/auth.ts`, `src/middlewares/rate-limit.ts`, `src/middlewares/validate.ts`, `src/middlewares/error.ts`.
- **Database (`src/database/`):** `knex.ts`, `cli.ts`, `create-staff.ts`, `seed.ts`, and 8 migrations (`001_init.ts` through `008_seo_landings.ts`).
- **Modules:**
  - `public/routes.ts`: Health, lenders, lender logos, OTP send/verify, leads, offers, applications, credit-score requests, callbacks, partners, grievances, blogs, page SEO, page content, SEO landings.
  - `admin/auth.ts`, `admin/routes.ts`: Staff login/logout/me, admin overview, leads CRUD/detail/CSV, lenders & logo upload, rate cards, operational queues (`callbacks`, `partners`, `grievances`, `scores`).
  - `seo/routes.ts`, `seo/landings.ts`, `seo/page-content.ts`, `seo/sanitize-html.ts`: SEO overview, blogs CRUD, pages draft/publish, products/locations CRUD, landings CRUD/bulk/duplicate/status, HTML sanitization.
  - Services: `customers.service.ts`, `otp.service.ts`, `offers.service.ts`, `audit.service.ts`.
  - Crypto: `utils/crypto.ts` (AES-256-GCM encryption + HMAC-SHA256 blind indexes + `maskMobile` helper).

### 2.3 `apps/frontend` (`@dk/frontend`)

- **Public Routes (`src/app/(site)/`, `/apply`, `/credit-score`):** Server-rendered/ISR pages with dynamic backend fetches via `src/lib/api.server.ts` and `src/lib/page-content.ts`.
- **Proxy:** `next.config.ts` proxies `/api/v1/:path*` to `API_INTERNAL_URL` (default `http://127.0.0.1:4000/api/v1`) and defines security headers.
- **Staff Portals:** `/admin/(panel)` and `/seo/(panel)` client-driven workspaces reading/writing `/api/v1/admin/*` and `/api/v1/seo/*` using `HttpOnly` session cookie `dk_session`.

---

## 3. Baseline Build, Lint, Test & Audit Observations

Executed baseline checks prior to code changes:

| Check                     | Command                            | Baseline Result        | Summary                                                                                                                        |
| ------------------------- | ---------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| TypeScript                | `pnpm -r typecheck`                | **PASS**               | All 3 workspace packages compiled with zero TS errors                                                                          |
| Backend Build             | `pnpm --filter @dk/backend build`  | **PASS**               | `tsup` bundled server + CLI entrypoints cleanly                                                                                |
| Frontend Build            | `pnpm --filter @dk/frontend build` | **PASS**               | `next build` compiled 48 static/SSG/dynamic routes                                                                             |
| Shared Tests              | `pnpm --filter @dk/shared test`    | **PASS**               | 14/14 passed                                                                                                                   |
| Frontend Unit Tests       | `pnpm --filter @dk/frontend test`  | **PASS**               | 5/5 passed                                                                                                                     |
| Frontend ESLint           | `pnpm --filter @dk/frontend lint`  | **FAIL**               | **8 errors, 19 warnings** (`react-hooks/set-state-in-effect`, `react-hooks/immutability`, unused vars in `ScoreFlow.tsx` etc.) |
| Prettier Formatting       | `pnpm exec prettier --check .`     | **FAIL**               | **43 files** fail formatting check                                                                                             |
| Backend Integration Tests | `pnpm --filter @dk/backend test`   | **BLOCKED (baseline)** | `ECONNREFUSED 127.0.0.1:5432` (PostgreSQL service stopped; Docker daemon stopped)                                              |
| Dependency Audit          | `pnpm audit`                       | **FAIL**               | **3 advisories:** 1 Critical (`cross-spawn <7.1.0`), 2 Moderate (`minimatch`)                                                  |

---

## 4. Major Architectural & Code Defects Identified (Phase 1)

### 4.1 Critical Security & RBAC Findings (P0)

1. **Unverified OTP Bypass & Pre-OTP Record Creation (`apps/backend/src/modules/public/routes.ts:105-181`):**
   - `POST /api/v1/otp/send` with `purpose: 'apply'` + `loan` writes to `customers`, `consents`, and `leads` and immediately returns `{ leadId, leadToken }` **before** OTP verification (`POST /api/v1/otp/verify`).
   - Any caller holding the returned `leadId` and `leadToken` can immediately fetch offers (`GET /leads/:id/offers`) and submit a loan application (`POST /applications`) for **any arbitrary mobile number** without proving possession of the OTP.
   - Similarly, `purpose: 'score'` + `scoreRequest` creates a `credit_score_requests` record and bureau consent row prior to OTP verification and without validating `consentBureau: true`.
2. **Broken RBAC on `/api/v1/admin/*` (`apps/backend/src/modules/admin/routes.ts:17`):**
   - Router uses `requireStaff` (`['admin', 'agent', 'seo_manager']`), allowing an `seo_manager` account to bypass role boundaries and directly call `GET /admin/overview`, `GET /admin/leads`, `GET /admin/leads/:id` (decrypting PAN, DOB, email, mobile), `PATCH /admin/leads/:id`, and `GET/PATCH /admin/queues/:queue`.

### 4.2 High-Priority Findings (P1)

3. **Unmasked Mobiles in Lead List & CSV Export (`apps/backend/src/modules/admin/routes.ts:100,214,264`):**
   - `GET /admin/leads` and `GET /admin/leads.csv` decrypt and expose full mobile numbers instead of calling `maskMobile()` (`utils/crypto.ts`), contradicting `docs/security.md` and failing `apps/backend/tests/admin.test.ts:50-51`.
4. **XSS Risks & Missing Frontend CSP:**
   - `apps/frontend/src/app/seo/(panel)/landings/LandingEditor.tsx:740-742` renders raw `shortDescription`, `mainDescription`, and `subDescription` HTML via `dangerouslySetInnerHTML` without client sanitization.
   - `apps/backend/src/modules/seo/sanitize-html.ts` uses regex attribute stripping that allows malformed tags/attributes and permits protocol-relative `//` URLs in `href`.
   - `packages/shared/src/landing-page.ts:49` accepts arbitrary strings in `internalLinks.href` (allowing `javascript:` links), and `lib/markdown.ts` allows protocol-relative `//` links.
   - `apps/frontend/next.config.ts` omits a `Content-Security-Policy` header; `apps/backend/src/app.ts` Helmet `Cross-Origin-Resource-Policy: same-origin` can block cross-origin `/lenders/:id/logo` assets if frontend and API sit on distinct origins.
5. **Transaction & Concurrency Gaps (`offers.service.ts`, `public/routes.ts`, `admin/routes.ts`, `seo/*`):**
   - `POST /applications` does not lock the `leads` row (`forUpdate`) and leaves `leads.status` as `'new'` instead of transitioning/protecting duplicate submissions.
   - Updating a `'new'` lead within 30 minutes leaves stale `offer_snapshots` cached rather than refreshing snapshots.
   - Multi-write operations in `callbacks`, `PATCH /admin/leads/:id`, `seo/pages/publish`, `seo/landings/bulk`, `seo/landings/:id/status`, `seo/landings/:id/duplicate`, and `ensurePageDocuments` execute outside DB transactions; bulk and seed endpoints use N+1 loops.
6. **Production Environment & Auth Hardening Gaps:**
   - `apps/backend/src/config/env.ts` does not enforce `COOKIE_SECURE=true` or `DATABASE_SSL=true` when `NODE_ENV=production`.
   - `apps/backend/src/middlewares/rate-limit.ts` bypasses all rate limits when `OTP_ECHO=true` and uses an in-memory store (unsafe for PM2 cluster `instances: 2`).
   - `apps/backend/src/modules/admin/auth.ts` checks lock status before verifying password (allowing email/lockout enumeration) and updates `failed_logins` non-atomically.
   - `apps/backend/src/middlewares/auth.ts` `sameOrigin` passes requests that omit the `Origin` header.
7. **Broken `/credit-score` Flow & E2E Mismatch (`apps/frontend/src/components/score/ScoreFlow.tsx`):**
   - `ScoreFlow.tsx` has its form/OTP handler commented out behind a `"Credit Score Check Paused"` view, causing `e2e/apply.spec.ts:42-52` to fail and leaving 16 ESLint unused-variable warnings + dead `ScoreGauge.tsx` referencing removed font `--font-bricolage`.
8. **Exposed Draft/Dev Copy & Missing Business Data (`ProsePage.tsx`, `NotFoundBody.tsx`, `site.ts`):**
   - `LegalDraftNotice` renders on `/privacy` and `/terms` in production despite JSDoc stating it is dev/draft-only.
   - `NotFoundBody.tsx` contains developer debugging text (`"random paths like /hoh"`).
   - `apps/frontend/src/lib/site.ts` contains placeholder brackets (`[REDACTED_OFFICER_PLACEHOLDER]`, `[REDACTED_ADDRESS_PLACEHOLDER]`, dummy numbers/email) requiring business sign-off.

### 4.3 Medium & Low Findings (P2/P3)

9. **Missing Parameter/Query Validation Causing API 500s:**
   - 18 route handlers accept `:id` / `:stateId` without UUID validation (Postgres `22P02` -> 500).
   - `GET /seo-landings/by-path`, `GET /seo/pages/document`, `GET /seo/landings` use inline `.parse()` instead of `.safeParse()` / middleware (throws 500 `ZodError` instead of 422).
   - `GET /admin/leads` `status` query lacks `z.enum(LEAD_STATUSES)` and `page` lacks an upper cap.
   - Unhandled unique/FK constraint violations on lenders, rate cards, blogs, products, and locations.
10. **Validation & Contract Inconsistencies:**
    - `dobSchema` silently rolls invalid calendar dates (e.g., `1990-02-31` -> March 3).
    - `rupeesSchema` strips `.` characters (`"50000.50"` becomes `5000050`).
    - `loanRequestSchema` does not validate per-product `PRODUCTS[slug].amount` bounds or `tenureMonths === 0` for `credit-cards`.
    - Public honeypot (`if (b.website) return 201`) is unreachable because Zod `.max(0)` rejects with `422` first.
    - `POST /seo/landings/:id/duplicate` drops `internalLinks` and published timestamp behavior differs across `PUT`, `PATCH /status`, and `bulk`.
11. **Frontend UI, Routing, Asset & SEO Bugs:**
    - Missing `favicon.ico` / `app/icon.svg` causes every `/favicon.ico` request to invoke `[product]/[[...location]]/page.tsx` and incur a ~1.5–2.0s 404.
    - `.btn-secondary` class in `seo/(panel)/blogs/[id]/page.tsx` and `seo/(panel)/pages/edit/page.tsx` does not exist in `globals.css`.
    - `SiteHeader.tsx` displays non-functional dropdown carets (`▾`) on `Loans` and `Calculators`.
    - `StepVerify.tsx:118` `onResend` omits `{ loan, utm }` context; `ApplyFlow.tsx` module-level `handoffCache` leaks across navigations; `StepDetails.tsx` displays APR/EMI summary for `credit-cards`.
    - `resolvePageMetadata` ignores `ogTitle`, `ogDescription`, and `ogImage` stored in `page_seo` / `page_documents`.
    - `[product]/[[...location]]/page.tsx` collapses `{ robotsIndex: true, robotsFollow: false }` into `noindex, nofollow` and links product breadcrumb to `/${page.productSlug}` instead of `/loans/${page.productSlug}`.
    - `FaqList.tsx` renders sanitized FAQ HTML strings as plain text rather than formatted text/HTML, and `seo/(panel)/landings/page.tsx` uses `window.location.href` instead of `router.push`.

---

## 5. Incomplete Features Relative to Prompt Scope

The following requested CRM/platform modules do **not** exist in the current implementation and are documented as incomplete/out-of-scope features rather than silent regressions:

1. Admin password reset / forgot-password UI & API (staff passwords are set via CLI `create-staff.ts` only).
2. Admin staff user management & RBAC management UI (CLI `staff:create` only).
3. Standalone Customers directory & Applications tracking module (managed inside `/admin/leads/[id]`).
4. Commission calculation & lender payout ledger.
5. Audit logs viewer UI (`audit_log` is populated in PostgreSQL, no API/UI viewer).
6. Automated DPDP consent withdrawal / data erasure self-service portal.
7. Live SMS OTP (`OTP_PROVIDER=msg91` unconfigured locally), Credit Bureau API (`BUREAU_PROVIDER=none`), and external lender/RuLoans API integrations.

---

## 6. Infrastructure & Deployment Drift

- **Two competing deployment mechanisms exist:** `.github/workflows/deploy.yml` + `ecosystem.config.cjs` + `infra/scripts/deploy.sh` + `infra/nginx/dkfinance.conf` (PM2 host deployment) vs. `docker-compose.prod.yml` + `infra/docker/*.Dockerfile` + `infra/nginx/prod-https.conf.template` (Docker deployment). `docs/deployment-docker.md` notes `.github/workflows/deploy.yml` is deprecated for Docker deploys, but the workflow file remains active on `v*` tag pushes.
- **Nginx config discrepancies:** `prod-https.conf.template` lacks the `/_next/static/` immutable cache block and `preload` HSTS directive present in `dkfinance.conf`.
- **Body limit discrepancy:** `docs/security.md` states `100 KB`, Nginx enforces `128k` (`256k` for logo upload), and Express enforces `500kb`.
- **PM2 cluster rate limiting:** `ecosystem.config.cjs` runs `dk-api` with `instances: 2`, while `rate-limit.ts` uses an in-memory store per process (halving effective brute-force/OTP protection per node).
- **Root build/Docker dependency:** `infra/docker/backend.Dockerfile` downloads `global-bundle.pem` over unpinned HTTPS without checksum verification during image build.
