# 02 — Backend & API QA Report

- **Audit Date**: 2026-12-04
- **Backend Stack**: Node.js `>=22`, Express `5.1.0`, TypeScript `5.8`, Knex `3.1.0` (`pg` `8.16`), Zod `3.24` (`@dk/shared`), Pino `9.6`, `helmet` `8.1`, `express-rate-limit` `7.5`, `argon2` `0.41`.
- **Execution Environment**: Isolated in-process Supertest (`233/233` backend tests passed) + fresh adversarial HTTP/DB probes against disposable local PostgreSQL `18` (`127.0.0.1:55432`, zero remote DB connections).

---

## 1. Complete Backend API Inventory (65 Endpoints)

All endpoints are mounted under `/api/v1` in `apps/backend/src/app.ts:43-50`.

### 1.1 System & Public Customer Endpoints (19 Endpoints)

|  #  | Method & Path                        | Source (`filepath:line`) | Auth                        | Rate Limiter                              | Validation                | Success Code | Frontend Consumer / Status                                                                           |
| :-: | :----------------------------------- | :----------------------- | :-------------------------- | :---------------------------------------- | :------------------------ | :----------: | :--------------------------------------------------------------------------------------------------- |
|  1  | `GET /api/v1/health`                 | `app.ts:43`              | Public                      | None                                      | None                      |    `200`     | Docker/Deploy health probe (`SELECT 1`).                                                             |
|  2  | `GET /api/v1/products`               | `public/routes.ts:50`    | Public                      | None                                      | None                      |    `200`     | `lib/products.ts` (active products + min rate).                                                      |
|  3  | `GET /api/v1/products/:slug`         | `public/routes.ts:74`    | Public                      | None                                      | `isProductSlug`           | `200`/`404`  | Unused directly by Next SSR (uses `@dk/shared` catalogue + `/products`), tested in `public.test.ts`. |
|  4  | `GET /api/v1/lenders`                | `public/routes.ts:95`    | Public                      | None                                      | None                      |    `200`     | `PartnerDirectory.tsx` (`/lending-partners`).                                                        |
|  5  | `GET /api/v1/page-content`           | `public/routes.ts:110`   | Public                      | None                                      | `?path=` optional         |    `200`     | `lib/page-content.ts` (CMS published docs).                                                          |
|  6  | `GET /api/v1/page-seo`               | `public/routes.ts:122`   | Public                      | None                                      | None                      |    `200`     | `lib/page-seo.ts` (**drops `og_image` — `DEF-028`**).                                                |
|  7  | `GET /api/v1/blogs`                  | `public/routes.ts:346`   | Public                      | None                                      | `?limit=` (`1..50`)       |    `200`     | `lib/blogs.ts` (`/blog`, `sitemap.ts`).                                                              |
|  8  | `GET /api/v1/blogs/:slug`            | `public/routes.ts:365`   | Public                      | None                                      | `:slug` param             | `200`/`404`  | `lib/blogs.ts` (`/blog/[slug]`).                                                                     |
|  9  | `GET /api/v1/seo-landings`           | `public/routes.ts:388`   | Public                      | None                                      | None                      |    `200`     | `lib/seo-landings.ts` (`generateStaticParams`, `sitemap.ts`).                                        |
| 10  | `GET /api/v1/seo-landings/by-path`   | `public/routes.ts:404`   | Public                      | None                                      | `?path=` regex            | `200`/`404`  | `lib/seo-landings.ts` (`/[product]/[[...location]]`).                                                |
| 11  | `POST /api/v1/calculators/emi`       | `public/routes.ts:132`   | Public                      | None                                      | `emiInputSchema`          |    `200`     | API parity endpoint (frontend computes client-side via `@dk/shared`).                                |
| 12  | `POST /api/v1/otp/send`              | `public/routes.ts:137`   | Public                      | `otpLimiter` (6/15m IP) + DB 3/15m mobile | `otpSendSchema`           |    `201`     | `StepVerify.tsx`, `ScoreFlow.tsx`.                                                                   |
| 13  | `POST /api/v1/otp/verify`            | `public/routes.ts:141`   | Public                      | `otpVerifyLimiter` (15/15m IP) + 5 tries  | `otpVerifySchema`         |    `200`     | `StepVerify.tsx`, `ScoreFlow.tsx` (**replayable token — `DEF-017`**).                                |
| 14  | `POST /api/v1/leads`                 | `public/routes.ts:145`   | OTP Token                   | `writeLimiter` (20/15m)                   | `leadCreateSchema`        |    `201`     | `StepVerify.tsx` (**30m reuse mutates applied lead — `DEF-002`**).                                   |
| 15  | `GET /api/v1/leads/:id/offers`       | `public/routes.ts:205`   | OTP Token (`leadId` scoped) | None                                      | UUID + token match        |    `200`     | `StepOffers.tsx` (**`credit-cards` always `0` offers — `DEF-006`**).                                 |
| 16  | `POST /api/v1/applications`          | `public/routes.ts:219`   | OTP Token (`leadId` scoped) | `writeLimiter` (20/15m)                   | `applicationCreateSchema` | `201`/`200`  | `StepDetails.tsx` (**drops 2nd app in 30m — `DEF-002`**).                                            |
| 17  | `POST /api/v1/credit-score/requests` | `public/routes.ts:246`   | OTP Token                   | `writeLimiter` (20/15m)                   | `creditScoreSchema`       |    `201`     | **DEAD / PAUSED IN UI (`DEF-037`)** — `ScoreFlow.tsx` disabled; records `provider='pending'` only.   |
| 18  | `POST /api/v1/callbacks`             | `public/routes.ts:281`   | Public                      | `writeLimiter` (20/15m)                   | `callbackSchema`          | `201`/`200`  | `CallbackForm.tsx` (**`500` on >80 name / >60 city `DEF-005`; fake consent `DEF-004`**).             |
| 19  | `POST /api/v1/partners`              | `public/routes.ts:304`   | Public                      | `writeLimiter` (20/15m)                   | `partnerSchema`           |    `201`     | `PartnerForm.tsx` (**`500` on >80 name / >60 city `DEF-005`; 0 consent `DEF-004`**).                 |
| 20  | `POST /api/v1/grievances`            | `public/routes.ts:323`   | Public                      | `writeLimiter` (20/15m)                   | `grievanceSchema`         |    `201`     | `GrievanceForm.tsx` (**`500` on >80 name `DEF-005`; 0 consent `DEF-004`**).                          |

_(Note: System health `1` + Public `19` = `20` public/system routes.)_

### 1.2 Staff Authentication & Admin Operations Endpoints (18 Endpoints)

|  #  | Method & Path                           | Source (`filepath:line`) | Role Guard                                            | Rate Limiter                           | Validation                                            |   Success Code    | Defects / Notes                                                                                           |
| :-: | :-------------------------------------- | :----------------------- | :---------------------------------------------------- | :------------------------------------- | :---------------------------------------------------- | :---------------: | :-------------------------------------------------------------------------------------------------------- |
| 21  | `POST /api/v1/admin/auth/login`         | `admin/auth.ts:32`       | Public                                                | `loginLimiter` (10/15m IP) + 5 DB lock | `loginSchema`                                         | `200`/`401`/`423` | **Lockout password oracle (`DEF-012`), unlogged failures (`DEF-016`)**.                                   |
| 22  | `POST /api/v1/admin/auth/logout`        | `admin/auth.ts:99`       | Cookie optional                                       | None                                   | None                                                  |       `204`       | **No audit log entry (`DEF-016`)**.                                                                       |
| 23  | `GET /api/v1/admin/auth/me`             | `admin/auth.ts:109`      | `requireStaff` (`admin`, `agent`, `seo_manager`)      | None                                   | Cookie HMAC + DB                                      |    `200`/`401`    | Used by both `/admin` and `/seo` layouts.                                                                 |
| 24  | `GET /api/v1/admin/overview`            | `admin/routes.ts:74`     | `requireStaff` + `blockSeoManager` (`admin`, `agent`) | None                                   | None                                                  |       `200`       | Runs 8 sequential/parallel `COUNT(*)` queries (`DEF-038`).                                                |
| 25  | `GET /api/v1/admin/leads`               | `admin/routes.ts:107`    | `admin`, `agent`                                      | None                                   | `leadFilterSchema` (`page`, `status`, `product`, `q`) |       `200`       | Masks mobile (`******1234`), uses `mobile_hash` for exact mobile search.                                  |
| 26  | `GET /api/v1/admin/leads/:id`           | `admin/routes.ts:177`    | `admin`, `agent`                                      | None                                   | UUID param                                            |    `200`/`404`    | Decrypts mobile/email, masks PAN (`XXXXXX5678K`), logs `lead.viewed` (**500 in read-only DB `DEF-023`**). |
| 27  | `PATCH /api/v1/admin/leads/:id`         | `admin/routes.ts:195`    | `admin`, `agent`                                      | None                                   | `patchLeadSchema`                                     |    `200`/`404`    | Updates status + optional `lead_notes` + `audit_log`.                                                     |
| 28  | `GET /api/v1/admin/leads.csv`           | `admin/routes.ts:228`    | `requireAdmin` (`admin` only)                         | None                                   | `leadFilterSchema`                                    |       `200`       | **Ignores `page`, buffers 10,000 rows & synchronous AES decryptions (`DEF-032`)**.                        |
| 29  | `GET /api/v1/admin/queues/:queue`       | `admin/routes.ts:298`    | `admin`, `agent`                                      | None                                   | `callbacks\|partners\|grievances\|credit-score`       |       `200`       | **Exposes bulk plaintext PAN (`FGHIJ5678K`) to `agent` with `entity_id: null` (`DEF-003`)**.              |
| 30  | `PATCH /api/v1/admin/queues/:queue/:id` | `admin/routes.ts:365`    | `admin`, `agent`                                      | None                                   | `queueStatusSchema`                                   |    `200`/`404`    | Updates queue item status + `resolved_at` on grievances + `audit_log`.                                    |
| 31  | `GET /api/v1/admin/lenders`             | `admin/routes.ts:400`    | **`admin`, `agent` (Missing `requireAdmin`!)**        | None                                   | None                                                  |       `200`       | **RBAC gap (`DEF-015`)** — UI hides tab from `agent`, API returns `200`.                                  |
| 32  | `POST /api/v1/admin/lenders`            | `admin/routes.ts:409`    | `requireAdmin`                                        | None                                   | `lenderSchema`                                        |    `201`/`409`    | Creates lender + `audit_log`.                                                                             |
| 33  | `PATCH /api/v1/admin/lenders/:id`       | `admin/routes.ts:438`    | `requireAdmin`                                        | None                                   | `lenderSchema.partial()`                              |    `200`/`404`    | Updates lender + `audit_log`.                                                                             |
| 34  | `GET /api/v1/admin/rate-cards`          | `admin/routes.ts:549`    | **`admin`, `agent` (Missing `requireAdmin`!)**        | None                                   | None                                                  |       `200`       | **RBAC gap (`DEF-015`)** — returns underwriting floors to `agent`.                                        |
| 35  | `POST /api/v1/admin/rate-cards`         | `admin/routes.ts:504`    | `requireAdmin`                                        | None                                   | `rateCardSchema`                                      |       `201`       | **Accepts `effectiveTo < effectiveFrom` (`DEF-022`); forbids `minTenure=0` (`DEF-006`)**.                 |
| 36  | `PATCH /api/v1/admin/rate-cards/:id`    | `admin/routes.ts:532`    | `requireAdmin`                                        | None                                   | `{ active: boolean }`                                 |    `200`/`404`    | Toggles rate card active state + `audit_log`.                                                             |

_(36 cumulative endpoints so far; plus 29 SEO endpoints below = **65 total API endpoints**.)_

### 1.3 SEO & Content Management Endpoints (29 Endpoints)

All mounted under `/api/v1/seo` with `requireStaff` + `requireSeoAccess` (`admin` or `seo_manager` only; `agent` receives `403` — verified across all routes).

|  #  | Method & Path                                  | Source (`filepath:line`) | Role Guard                    | Purpose & Audit Findings                                                                                               |
| :-: | :--------------------------------------------- | :----------------------- | :---------------------------- | :--------------------------------------------------------------------------------------------------------------------- |
| 37  | `GET /api/v1/seo/pages`                        | `seo/routes.ts:375`      | `admin`, `seo_manager`        | Lists `page_seo` + `page_content` summary rows.                                                                        |
| 38  | `PUT /api/v1/seo/pages`                        | `seo/routes.ts:391`      | `admin`, `seo_manager`        | **LEGACY / BYPASS (`DEF-037`)** — Unused by frontend; writes directly to `page_seo` bypassing draft/publish revisions. |
| 39  | `GET /api/v1/seo/pages/document`               | `seo/routes.ts:432`      | `admin`, `seo_manager`        | Reads draft/published CMS document + revision history (`limit 25`).                                                    |
| 40  | `PUT /api/v1/seo/pages/document`               | `seo/routes.ts:456`      | `admin`, `seo_manager`        | Saves draft or publishes CMS document (**`syncPageSeo` drops `ogImage` — `DEF-028`**).                                 |
| 41  | `POST /api/v1/seo/pages/revert`                | `seo/routes.ts:506`      | `admin`, `seo_manager`        | Reverts draft to a prior `page_content_revisions` snapshot.                                                            |
| 42  | `GET /api/v1/seo/blogs`                        | `seo/routes.ts:144`      | `admin`, `seo_manager`        | Lists all blog posts (**unpaginated — `DEF-050`**).                                                                    |
| 43  | `GET /api/v1/seo/blogs/:id`                    | `seo/routes.ts:152`      | `admin`, `seo_manager`        | Fetches single blog post by UUID.                                                                                      |
| 44  | `POST /api/v1/seo/blogs`                       | `seo/routes.ts:160`      | `admin`, `seo_manager`        | Creates blog post (`201` / `409` duplicate slug).                                                                      |
| 45  | `PATCH /api/v1/seo/blogs/:id`                  | `seo/routes.ts:194`      | `admin`, `seo_manager`        | Updates blog post (`200` / `404` / `409`).                                                                             |
| 46  | `DELETE /api/v1/seo/blogs/:id`                 | `seo/routes.ts:241`      | `admin`, `seo_manager`        | Hard-deletes blog post (`204`).                                                                                        |
| 47  | `GET /api/v1/seo/dashboard`                    | `seo/landings.ts:386`    | `admin`, `seo_manager`        | Counts landing pages, products, locations, blogs, and recent 8 updates.                                                |
| 48  | `GET /api/v1/seo/products`                     | `seo/landings.ts:413`    | `admin`, `seo_manager`        | Lists `seo_products`.                                                                                                  |
| 49  | `POST /api/v1/seo/products`                    | `seo/landings.ts:418`    | `admin`, `seo_manager`        | Creates SEO product (`201` / `409` reserved root or duplicate slug).                                                   |
| 50  | `PATCH /api/v1/seo/products/:id`               | `seo/landings.ts:433`    | `admin`, `seo_manager`        | Toggles `active` / updates name or sort order.                                                                         |
| 51  | `GET /api/v1/seo/locations`                    | `seo/landings.ts:449`    | `admin`, `seo_manager`        | Lists states and cities (`?type=state\|city`).                                                                         |
| 52  | `POST /api/v1/seo/locations`                   | `seo/landings.ts:476`    | `admin`, `seo_manager`        | Creates state/city (**allows duplicate state slugs `[201, 201]` — `DEF-021`**).                                        |
| 53  | `PUT /api/v1/seo/locations/:id`                | `seo/landings.ts:457`    | `admin`, `seo_manager`        | **UNUSED & STALE PATHS (`DEF-037`)** — Renaming a state/city slug does not recompute child `seo_landing_pages.path`.   |
| 54  | `PATCH /api/v1/seo/locations/:id`              | `seo/landings.ts:500`    | `admin`, `seo_manager`        | Toggles location `active` flag.                                                                                        |
| 55  | `DELETE /api/v1/seo/locations/:id`             | `seo/landings.ts:512`    | `admin`, `seo_manager`        | Deletes location (`409` if referenced by landing pages).                                                               |
| 56  | `GET /api/v1/seo/landing-pages`                | `seo/landings.ts:198`    | `admin`, `seo_manager`        | Paginated/filtered list (`status`, `productId`, `stateId`, `cityId`, `q`, `page`, `pageSize`).                         |
| 57  | `GET /api/v1/seo/landing-pages/:id`            | `seo/landings.ts:242`    | `admin`, `seo_manager`        | Fetches landing page + FAQs + internal links + revisions.                                                              |
| 58  | `POST /api/v1/seo/landing-pages`               | `seo/landings.ts:255`    | `admin`, `seo_manager`        | Creates landing page (**XSS bypass in `sanitizeLandingHtml` — `DEF-001`**).                                            |
| 59  | `PUT /api/v1/seo/landing-pages/:id`            | `seo/landings.ts:316`    | `admin`, `seo_manager`        | Updates landing page in transaction + snapshots revision.                                                              |
| 60  | `DELETE /api/v1/seo/landing-pages/:id`         | `seo/landings.ts:370`    | `requireAdmin` (`admin` only) | Hard-deletes landing page (`seo_manager` gets `403`, must archive instead).                                            |
| 61  | `POST /api/v1/seo/landing-pages/:id/duplicate` | `seo/landings.ts:527`    | `admin`, `seo_manager`        | Clones landing page + FAQs + links as draft.                                                                           |
| 62  | `POST /api/v1/seo/landing-pages/bulk-status`   | `seo/landings.ts:551`    | `admin`, `seo_manager`        | Bulk status transition (**race/batch duplicate published pages — `DEF-021`**).                                         |
| 63  | `POST /api/v1/seo/landing-pages/bulk-generate` | `seo/landings.ts:598`    | `admin`, `seo_manager`        | Matrix draft generator up to 500 combos (**sequential N+1 loop — `DEF-038`**).                                         |
| 64  | `GET /api/v1/seo/media`                        | `seo/landings.ts:689`    | `admin`, `seo_manager`        | Lists uploaded media assets (`limit 200`).                                                                             |
| 65  | `POST /api/v1/seo/media`                       | `seo/landings.ts:696`    | `admin`, `seo_manager`        | Base64 upload (`<=4MB`) to local disk (`uploads/seo`, **ephemeral + no magic-byte check — `DEF-040`**).                |

---

## 2. Critical & High Backend API Findings

### 2.1 `DEF-005` (P1) — Unhandled PostgreSQL `22001` (`HTTP 500`) on Validated Public Forms

- **Reproduced Live**:
  - `POST /api/v1/callbacks` with `85`-char `name`: **`HTTP 500`** (`{"error":"Something went wrong. Please try again in a moment.","code":"INTERNAL_ERROR"}`)
  - `POST /api/v1/callbacks` with `65`-char `city`: **`HTTP 500`**
  - `POST /api/v1/partners` with `85`-char `name`: **`HTTP 500`**
  - `POST /api/v1/grievances` with `85`-char `name`: **`HTTP 500`**
- **Root Cause**: `packages/shared/src/validation.ts:25` defines `personNameSchema` with `.max(100)` and `citySchema` (`line 30`) with `.max(80)`, whereas `apps/backend/src/database/migrations/004_requests.ts:25,29,40,44,54` and `003_leads.ts:83` define `name` as `varchar(80)` and `city` as `varchar(60)`. PostgreSQL rejects strings between `81–100` (or `61–80`) characters with SQLSTATE `22001` (`value too long for type character varying`), falling through to `errorHandler` as an unhandled `500`.

### 2.2 `DEF-023` (P2) — Read-Only Database Sessions Crash Admin Read Endpoints with `HTTP 500`

- **Reproduced Live**: Executed `SET SESSION Characteristics AS TRANSACTION READ ONLY` (mirroring `db-guard.ts` `--readonly-db` mode) and invoked `GET /api/v1/admin/leads/:id`: returned **`HTTP 500`**.
- **Root Cause**: `GET /admin/leads/:id` (`admin/routes.ts:189`), `GET /admin/queues/:queue` (`line 359`), and `GET /admin/leads.csv` (`line 280`) call `await audit(...)` (`admin/audit.ts:13`), which executes `INSERT INTO audit_log` without handling PostgreSQL `25006` (`cannot execute INSERT in a read-only transaction`).

### 2.3 Response Envelope, Transaction & Error Handling Review

- **Express 5 Async Safety**: Express `5.1.0` automatically forwards rejected promises from `async` route handlers to `errorHandler` (`middleware/error.ts:18-45`), preventing unhandled promise rejection process crashes.
- **Inconsistent Error Envelopes (`DEF-037`)**: Global `AppError` / Zod errors return `{ error: string, code: string, details?: Record<string, string[]> }`, whereas `seo/landings.ts:269,482,566` manually returns `{ error: string, field?: string }` without `code`, and duplicate `POST /applications` / `POST /callbacks` return `200` while fresh creates return `201`.
- **Transaction Rollback Coverage**:
  - `POST /applications` (`public/routes.ts:226`) wraps customer PII update + `applications` insert + `consents` insert inside `db.transaction()` — verified atomic rollback on error.
  - `PUT /seo/landing-pages/:id` (`seo/landings.ts:342`) wraps page update + FAQ replacement + internal links replacement + revision insert inside `db.transaction()`.
  - **Missing Transactions**: `computeAndSaveOffers()` (`offers.service.ts:91-97`) inserts up to 5 `offer_snapshots` rows without a transaction (`DEF-039`), and `bulkStatus` (`seo/landings.ts:551-587`) validates uniqueness outside a transaction before updating (`DEF-021`).
