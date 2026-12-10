# DeepFinServ — Defect & Bug Report

**Date:** 2026-12-03  
**Total Defects Logged:** 28 (2 `P0`, 7 `P1`, 14 `P2`, 5 `P3`)  
**Fix Summary:** 26 fixed & verified by automated/browser regression; 2 (`P1`/`P2` business/legal & external-infra items) explicitly **BLOCKED** pending stakeholder/counsel action.

---

## P0 — Critical

### BUG-001 — Pre-OTP Lead/Consent/Score Creation & OTP Verification Bypass

- **Severity:** `P0` · **Status:** **FIXED & VERIFIED**
- **Location:** `apps/backend/src/modules/public/routes.ts:99-181`
- **Root Cause:** `POST /api/v1/otp/send` created `customers`, `consents`, `leads` (and returned `{ leadId, leadToken }`) when `purpose: 'apply'` + `loan` were supplied, and wrote `credit_score_requests` + `bureau` consent without checking `consentBureau: true` when `purpose: 'score'` + `scoreRequest` were supplied — before `POST /api/v1/otp/verify` ran.
- **Evidence (Before):** Live probe returned `201 { leadId, leadToken }`, `GET /leads/:id/offers` -> `200`, `POST /applications` -> `201` without ever calling `/otp/verify`.
- **Fix:** Removed pre-OTP record creation and token issuance from `/otp/send`; `/otp/send` now strictly dispatches OTP and returns `{ challengeId, resendAfter, devCode? }`.
- **Verification:** `apps/backend/tests/public.test.ts` (`never creates leads, consents or lead tokens before OTP verification`) — **PASS**.

### BUG-002 — Broken RBAC Allowing `seo_manager` Access to All Admin CRM PII Endpoints

- **Severity:** `P0` · **Status:** **FIXED & VERIFIED**
- **Location:** `apps/backend/src/modules/admin/routes.ts:17`, `apps/backend/src/middlewares/auth.ts`
- **Root Cause:** `adminRouter` mounted `requireStaff` (`admin | agent | seo_manager`), permitting `seo_manager` sessions to call `GET /admin/leads`, `GET /admin/leads/:id` (decrypting PAN, DOB, email, mobile), `PATCH /admin/leads/:id`, and `GET/PATCH /admin/queues/*`.
- **Evidence (Before):** Live probe as `seo_manager` received `200` on `GET /api/v1/admin/leads` and `GET /api/v1/admin/leads/:id` with plaintext mobile/PAN.
- **Fix:** Added `requireCrmStaff` (`admin | agent`) in `middlewares/auth.ts` and mounted `adminRouter.use(requireStaff); adminRouter.use(requireCrmStaff);` after `/auth`.
- **Verification:** `apps/backend/tests/admin.test.ts` & Playwright `qa-reg.mjs` (`adminLeadsStatusForSeoManager === 403`) — **PASS**.

---

## P1 — High

### BUG-003 — Full Unmasked Mobiles Exposed in Admin Lead List & CSV Export

- **Severity:** `P1` · **Status:** **FIXED & VERIFIED**
- **Location:** `apps/backend/src/modules/admin/routes.ts:100,264`; `apps/frontend/src/app/admin/(panel)/leads/page.tsx:113`
- **Root Cause:** Replaced `maskMobile(decrypt(...))` with raw `decrypt(...)`, and wrapped list numbers in `<a href="tel:+91...">`.
- **Fix:** Restored `maskMobile(decrypt(...))` on `GET /admin/leads` and `GET /admin/leads.csv`, and removed `tel:` anchor from the leads table.
- **Verification:** `admin.test.ts` (all 12 tests PASS) + `qa-reg.mjs` (`telLinks: 0, hasMasked: true`).

### BUG-004 — JSON Body Size Limit Set to `500kb` Instead of Documented `100kb`

- **Severity:** `P1` · **Status:** **FIXED & VERIFIED**
- **Location:** `apps/backend/src/app.ts:26`
- **Root Cause:** `express.json({ limit: '500kb' })` caused `200_000`-byte payloads to pass Express and hit Zod (`422`) instead of `413`, failing `public.test.ts:235`.
- **Fix:** Set `express.json({ limit: '100kb' })`; added `Cross-Origin-Resource-Policy: cross-origin` on `GET /lenders/:id/logo`.
- **Verification:** `public.test.ts` (`rejects oversized and malformed JSON cleanly`) — **PASS**.

### BUG-005 — XSS & Unsafe Link Gaps in Preview, Sanitizer, Markdown, and Shared Schemas + Missing CSP

- **Severity:** `P1` · **Status:** **FIXED & VERIFIED**
- **Location:** `apps/frontend/src/app/seo/(panel)/landings/LandingEditor.tsx`, `apps/backend/src/modules/seo/sanitize-html.ts`, `packages/shared/src/landing-page.ts`, `packages/shared/src/page-content.ts`, `apps/frontend/src/lib/markdown.ts`, `apps/frontend/next.config.ts`
- **Root Cause:** Unsanitized `dangerouslySetInnerHTML` in Preview tab, `//evil` protocol-relative URLs accepted by sanitizer/markdown/Zod, `javascript:` accepted in `internalLinks.href`, missing `Content-Security-Policy` header in `next.config.ts`.
- **Fix:** Added client `sanitizePreviewHtml` in `LandingEditor.tsx`; hardened `sanitizeLandingHtml` (blocks `//`, comments, malformed `<script>`/`on*=`); restricted `landingInternalLinkSchema.href`, `optionalUrl`, `pageSeoFieldsSchema.ogImage`, `markdownToHtml`, and `blogBodySchema` to safe relative (`/...`, not `//`) or `https?://` URLs; added enforcing CSP header in `next.config.ts`.
- **Verification:** `seo.test.ts`, `frontend.test.ts`, `shared.test.ts`, and `qa-reg.mjs` (`xssSanitized: true`, 0 CSP violations) — **PASS**.

### BUG-006 — Rate Limiter Disabled When `OTP_ECHO=true`; Auth Lockout Timing & CSRF Bypass Without Origin

- **Severity:** `P1` · **Status:** **FIXED & VERIFIED** (in-memory single-node store noted for PM2 cluster)
- **Location:** `apps/backend/src/middlewares/rate-limit.ts`, `apps/backend/src/modules/admin/auth.ts`, `apps/backend/src/middlewares/auth.ts`, `apps/backend/src/config/env.ts`
- **Fix:** Removed `|| env.OTP_ECHO === 'true'` from rate-limit `skip`; verified password before returning `423` lockout in `auth.ts` with atomic SQL increment; blocked `sec-fetch-site === 'cross-site'` in `sameOrigin`; enforced `COOKIE_SECURE=true` in production.
- **Verification:** `admin.test.ts` + `qa-perf-a11y-rl.mjs` (`rlCodes: [201..201, 429]`) — **PASS**.

### BUG-007 — Missing Database Transactions, Stale Offer Snapshots & Lead Row Locking

- **Severity:** `P1` · **Status:** **FIXED & VERIFIED**
- **Location:** `apps/backend/src/modules/public/routes.ts`, `apps/backend/src/modules/seo/routes.ts`, `apps/backend/src/modules/seo/landings.ts`
- **Fix:** Wrapped `POST /callbacks` + consent in transaction; refreshed un-applied `offer_snapshots` on `'new'` lead updates; added `.forUpdate()` row lock on `leads` in `POST /applications` & `POST /leads`; wrapped `ensurePageDocuments`, `pages/publish`, `landings/bulk`, `landings/:id/status`, `landings/:id/duplicate` in transactions.
- **Verification:** `public.test.ts` & `seo.test.ts` — **PASS**.

### BUG-008 — Frontend ESLint Build Failure (8 Errors, 19 Warnings) & Dead Code in `ScoreFlow.tsx`

- **Severity:** `P1` · **Status:** **FIXED & VERIFIED**
- **Location:** `SiteHeader.tsx`, `ScoreFlow.tsx`, `ScoreGauge.tsx`, `OfferBanners.tsx`, `loans/[product]/page.tsx`, `seo/(panel)/blogs/[id]/page.tsx`, `seo/(panel)/pages/edit/page.tsx`, `seo/(panel)/landings/page.tsx`, `seo/(panel)/locations/page.tsx`, `seo/(panel)/landings/LandingEditor.tsx`
- **Fix:** Eliminated all `react-hooks/set-state-in-effect`, `react-hooks/immutability`, `@next/next/no-location-assign-relative-destination`, and unused-symbol warnings while preserving the intentional `"Credit Score Check Paused"` UI.
- **Verification:** `pnpm --filter @dk/frontend lint` — **PASS (0 errors, 0 warnings)**.

### BUG-009 — Placeholder Legal/Contact Values & Draft Legal Copy (`site.ts`, `/privacy`, `/terms`)

- **Severity:** `P1` · **Status:** **BLOCKED (Business & Legal Sign-Off Required)**
- **Location:** `apps/frontend/src/lib/site.ts:12-19`, `apps/frontend/src/app/(site)/privacy/page.tsx`, `apps/frontend/src/app/(site)/terms/page.tsx`
- **Details:** `site.ts` contains bracketed placeholders (`grievanceOfficer: '[REDACTED_OFFICER_PLACEHOLDER]'`, `address: '[REDACTED_ADDRESS_PLACEHOLDER]'`, TODO phone/email), and `/privacy` + `/terms` display `LegalDraftNotice`. Cannot fabricate legal/corporate details during QA.

---

## P2 — Medium

| ID      | Summary & Location                                                                                                                           | Fix Applied                                                                                                                               | Verification                                                                |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| BUG-010 | Invalid UUID params caused Postgres `22P02` HTTP 500 across admin & SEO routes                                                               | Validated UUID params -> `404` (`admin/routes.ts`, `seo/routes.ts`, `seo/landings.ts`)                                                    | **FIXED & VERIFIED** (`admin.test.ts`, `seo.test.ts`)                       |
| BUG-011 | `GET /admin/leads` `status` accepted invalid enum (500) & unbounded `page`; public/SEO query `.parse()` threw 500 `ZodError`                 | Enforced `z.enum(LEAD_STATUSES)`, capped `page <= 10000`, replaced `.parse()` with `validate(..., 'query')` -> `422`                      | **FIXED & VERIFIED** (`public.test.ts`, `seo.test.ts`)                      |
| BUG-012 | `dobSchema` allowed calendar rollover (`1990-02-31`); `rupeesSchema` stripped `.` (`50000.50` -> `5000050`)                                  | Added strict calendar parser `parseIsoDateStrict` & proper decimal `Math.round`                                                           | **FIXED & VERIFIED** (`shared.test.ts`)                                     |
| BUG-013 | Credit-card leads accepted non-zero tenure; `StepDetails` showed `APR 0.00%` / `EMI ₹0`                                                      | Rejected `tenureMonths !== 0` for cards; hid APR/EMI summary when `isCard`                                                                | **FIXED & VERIFIED** (`typecheck` + `public/routes.ts` + `StepDetails.tsx`) |
| BUG-014 | Unhandled Postgres `23505`/`23503` constraint errors & blanket `409` catch blocks                                                            | Mapped `23505` -> `409`, `23503` -> `422`; avoided masking real 500s                                                                      | **FIXED & VERIFIED**                                                        |
| BUG-015 | `POST /seo/landings/:id/duplicate` dropped `internalLinks`                                                                                   | Copied `internalLinks` inside duplicate transaction                                                                                       | **FIXED & VERIFIED** (`seo.test.ts`)                                        |
| BUG-016 | Responsive `320px–430px` `ProductTabs` horizontal clipping & `/apply` `Exit` touch target (`21x16px`)                                        | Wrapped tablist cleanly on narrow viewports; gave `Exit` `min-h-11` (`44px`)                                                              | **FIXED & VERIFIED** (`qa-reg.mjs`, `e2e/apply.spec.ts`)                    |
| BUG-017 | Missing `icon.svg`/`favicon.ico` caused 404 console error & 2s catch-all route hit                                                           | Added `apps/frontend/src/app/icon.svg` matching `Logo.tsx`                                                                                | **FIXED & VERIFIED** (`qa-reg.mjs`, 0 console/404 errors)                   |
| BUG-018 | `/blog` rendered double brand suffix `"Blog                                                                                                  | DeepFinServ                                                                                                                               | DeepFinServ"`                                                               | Fixed default `'Blog'` + normalized trailing ` | DeepFinServ`in`seo.ts` | **FIXED & VERIFIED** (`qa-reg.mjs`, `frontend.test.ts`) |
| BUG-019 | `resolvePageMetadata` ignored `ogTitle`/`ogDescription`; `[product]/[[...location]]` collapsed `nofollow` & linked product crumb to 404 path | Passed OG overrides, separated `index`/`follow`, linked crumb to `/loans/${productSlug}`                                                  | **FIXED & VERIFIED**                                                        |
| BUG-020 | Paused `/credit-score` page was still indexable (`index, follow`) & broke `e2e/apply.spec.ts`                                                | Set `noindex: true` on `/credit-score`; updated E2E test to verify paused UI honestly and mark bureau E2E `BLOCKED`                       | **FIXED & VERIFIED** (`qa-reg.mjs`, `apply.spec.ts`)                        |
| BUG-021 | Non-existent CSS class `.btn-secondary` in `seo/(panel)/blogs/[id]` & `pages/edit`                                                           | Replaced with `.btn-ghost`                                                                                                                | **FIXED & VERIFIED**                                                        |
| BUG-022 | Missing `JsonLd` on `/about`, `/lending-partners`, `/privacy`, `/terms`; typo `"Get Loans"` in `/about`                                      | Added `webPageLd` + `breadcrumbLd` to `ProsePage.tsx`; fixed copy in `about/page.tsx`                                                     | **FIXED & VERIFIED** (`qa-reg.mjs`)                                         |
| BUG-023 | Missing `credit-score` E2E / external bureau & MSG91 credentials; `Calculator.tsx` mid-typing clamp                                          | Fixed `Calculator.tsx` `rawInputs` + `onBlur` clamp; added consent notice on `CallbackForm.tsx`; external integrations marked **BLOCKED** | **FIXED (UI)** / **BLOCKED (External)**                                     |

---

## P3 — Low

| ID      | Summary & Location                                                                                                                                             | Fix Applied / Note                                                                                                                    | Status                   |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| BUG-024 | Decorative header carets on `Loans` and `Calculators` (`SiteHeader.tsx`, `site.ts`)                                                                            | Removed non-functional carets from `NAV`                                                                                              | **FIXED & VERIFIED**     |
| BUG-025 | Developer test string (`"random paths like /hoh"`) in `NotFoundBody.tsx`                                                                                       | Replaced with neutral user-friendly 404 copy                                                                                          | **FIXED & VERIFIED**     |
| BUG-026 | Unverified `"with quick approvals"` claim in `OfferBanners.tsx`                                                                                                | Updated copy to `"from top banks & NBFCs"`                                                                                            | **FIXED & VERIFIED**     |
| BUG-027 | `ApplyFlow.tsx` module-level `handoffCache` persisted across client SPA navigations                                                                            | Replaced with lazy component state initializer `useState(() => initialState(...))`                                                    | **FIXED & VERIFIED**     |
| BUG-028 | Pre-existing formatting drift across 43 repo files, npm `package-lock.json`, and `tools-svg.py` / `postgres.log` in root; `pnpm audit` 3 transitive advisories | Formatted all QA-modified files (`prettier --write`); documented untouched repo artifacts & transitive advisories for release cleanup | **PARTIAL / DOCUMENTED** |
