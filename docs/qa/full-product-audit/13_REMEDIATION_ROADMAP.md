# 13 — Remediation Roadmap

- **Audit Date**: 2026-12-04
- **Guiding Principle**: **Zero data risk, zero blind production edits, strict CI gating, and explicit owner sign-offs** before each phase advances. Do **not** begin implementation until the owner reviews and approves these audit reports.

---

## Phase 0 — Git Hygiene, Incident Redaction & Workstation Alignment _(Day 1 — Prerequisite for All Code Changes)_

**Objective**: Establish a clean, version-controlled baseline without losing any existing SEO/CMS or DB-safety work.

1. **`DEF-013` (P1 — Owner Approval Required)**:
   - Redact staging UUIDs, blind-index hash prefixes, SQL literals, and partial RDS hostname fragments from `docs/qa/STEP_02B_STAGING_DATA_INCIDENT_REPORT.md`, `docs/qa/QA_MASTER_PLAN.md:56`, and `docs/qa/STEP_02A_PRETTIER_CI_FIX_REPORT.md:119`.
   - Remove or relocate untracked scratch files (`tools-svg.py`, `postgres.log` — `DEF-048`).
   - Commit the verified working tree (`006–008` migrations, `db-guard.ts`, SEO portal, QA audit reports) onto a protected feature/release branch.
2. **`DEF-034` (P2 — Local Runtime)**:
   - Upgrade developer/runner default Node.js installation from `v20.20.0` to **Node `22 LTS`** matching `.nvmrc` and `package.json` `"engines": { "node": ">=22" }`.

---

## Phase 1 — Security, Data Integrity & Crash Blockers _(Days 2–3 — Unlocks `CONDITIONAL STAGING GO`)_

**Objective**: Eliminate all **P0** vulnerabilities/data-corruption bugs and **P1** security/crash blockers, with new automated regression tests.

1. **`DEF-001` (P0 — Stored XSS)**:
   - Install `sanitize-html` in `@dk/backend` and `dompurify` (`isomorphic-dompurify`) in `@dk/frontend`.
   - Replace regex sanitizers in `apps/backend/src/modules/seo/sanitize-html.ts` and `apps/frontend/src/components/seo/LandingEditor.tsx` with strict AST allowlists (`p, h2, h3, h4, ul, ol, li, strong, em, b, i, br, a[href]`, allowing only `http:`, `https:`, `mailto:`, and `/` schemes).
   - Add regression tests in `seo.test.ts` for `<a/href="javascript:alert(1)">`, `<iframe/srcdoc=...>`, HTML entities, and SVG/mathml vectors.
2. **`DEF-002` (P0 — 30m Lead Reuse & Application Drop)**:
   - In `POST /api/v1/applications` (`public/routes.ts:226`), update `leads.status` (e.g., `'contacted'` or `'applied'`) atomically inside the transaction, **and** add `.whereNotExists(...)` excluding leads that already have an `applications` row from the 30-minute reuse query (`line 147`).
   - Add integration test verifying back-to-back `₹3L` -> `₹8L` applications create independent leads, fresh offer snapshots, two `DK...` references, and two `bureau` consent rows.
3. **`DEF-005` (P1 — `HTTP 500` `varchar` Mismatch)**:
   - Add migration `009_schema_hardening.ts` widening `callbacks.name`, `partner_applications.name`, `grievances.name` to `varchar(100)` and `applications.city`, `callbacks.city`, `partner_applications.city` to `varchar(80)` (matching `@dk/shared`), plus global SQLSTATE `22001` -> `400` defense in `error.ts`.
4. **`DEF-012` & `DEF-003` & `DEF-011` (P1 — Auth, PAN RBAC & CVEs)**:
   - Reorder `admin/auth.ts:32-52` so `locked_until > now` always returns `423` regardless of password match, without resetting `failed_logins`.
   - Mask PAN (`maskPan`) and mobile on `GET /admin/queues/credit-score` (`admin/routes.ts:346-358`) and add `requireAdmin` to `GET /admin/lenders` & `GET /admin/rate-cards` (`DEF-015`).
   - Add `pnpm.overrides` for `cross-spawn >= 7.0.6` and `minimatch >= 9.0.7`; verify `pnpm audit` exits `0`.
5. **`DEF-010` (P1 — CI Gate on Deploy)**:
   - Wire `.github/workflows/deploy.yml` so deployment cannot start unless `typecheck`, `lint`, `prettier`, `vitest`, and `pnpm audit` succeed.

---

## Phase 2 — Product Compliance, Canonical SEO, Credit Cards & Release Safety _(Days 4–6 — Unlocks `PRODUCTION GO`)_

**Objective**: Resolve remaining **P1** business, legal, consent, SEO, and deployment rollback blockers alongside high-value **P2** fixes.

1. **Consent, Legal & Customer Copy (`DEF-004`, `DEF-008`, `DEF-009`, `DEF-020` — Owner + Counsel Sign-Off Required)**:
   - Add explicit consent checkboxes + `consent: z.literal(true)` to Callback, Partner, and Grievance forms; decouple optional marketing consent; add consent withdrawal endpoint.
   - Replace `/privacy` and `/terms` draft text with counsel-approved policies (`draft={false}`) and populate `NEXT_PUBLIC_COMPANY_*` and `NEXT_PUBLIC_GRIEVANCE_*`.
   - Remove unbacked email confirmation, advisor SMS, and free credit report claims from `StepDone`, `PartnerForm`, `CallbackForm`, `Hero`, and `/credit-score`.
2. **Credit Cards & Eligibility Alignment (`DEF-006`, `DEF-026` — Owner Product Decision Required)**:
   - Implement non-amortizing card matching for `tenureMonths === 0` (`product.kind === 'card'`) in `@dk/shared/src/offers.ts` + allow `minTenure = 0` on card rate cards (or pause Credit Cards in `/apply`), and align `dobSchema` (`18–70`) with per-product age bounds.
3. **Canonical `https://www.deepfinserv.in` & SEO Fixes (`DEF-007`, `DEF-014`, `DEF-021`, `DEF-024`, `DEF-028`, `DEF-029`)**:
   - Update `infra/nginx/dkfinance.conf`, `prod-https.conf.template`, `.github/workflows/deploy.yml`, `.env.example`, and `lib/site.ts` so `deepfinserv.in` `301`-redirects to **`https://www.deepfinserv.in`**.
   - Fix FAQ rendering in `FaqList.tsx` (`DEF-014`), guard `/loans/${productSlug}` and unpublished state breadcrumbs (`DEF-024`), add DB partial unique indexes on `seo_locations` and `seo_landing_pages` (`DEF-021`), wire `og:image`/`twitter:image` (`DEF-028`), and exclude `noindex` pages from `sitemap.ts` (`DEF-029`).
4. **Deployment Rollback, Portals & Security Depth (`DEF-010`, `DEF-016`–`DEF-019`, `DEF-022`, `DEF-023`, `DEF-025`, `DEF-027`, `DEF-030`–`DEF-034`)**:
   - Update `deploy.sh` to verify health before switching `/srv/dkfinance/current` (with automatic symlink rollback + pre-migration RDS snapshot check), quote SSM `.env` values in `fetch-env.sh`, add Nginx `/admin/auth/login` rate limit, fix Admin mobile / SEO collapsed logout buttons, add `error.tsx`/`loading.tsx`, and guard GTM `track()` behind `hasAnalyticsConsent()`.

---

## Phase 3 — Accessibility Polish, Scale Performance & Observability _(Post-Launch Sprint 1)_

**Objective**: Close remaining **P2/P3/P4** items (`DEF-032`, `DEF-035`–`DEF-056`):

- WCAG 2.1 AA contrast token adjustment (`#5c6282` muted, `#945700` warn), mobile drawer focus trap/`Escape`, `radiogroup` keyboard navigation, and `Field.tsx` `aria-describedby` (`DEF-035`, `DEF-036`).
- Streaming `/admin/leads.csv` (`DEF-032`), batched SQL in `bulk-generate` & `/admin/overview` (`DEF-038`), missing DB indexes & `updated_at` triggers (`DEF-039`), `next/image` dimensions (`DEF-043`).
- Backend ESLint + `@vitest/coverage-v8` + Admin/SEO Playwright specs (`DEF-044`), key-versioned AES-GCM ciphertext (`DEF-047`), S3-backed `/seo/media`, CloudWatch/Sentry alerting (`DEF-046`), and future Credit Bureau resilience (`DEF-045`).
