# 03 — Business Workflow QA Report

- **Audit Date**: 2026-12-04
- **Scope**: End-to-end verification of all implemented DeepFinserv customer, consent, OTP, staff/admin, and credit bureau workflows against isolated local PostgreSQL `18` (`127.0.0.1:55432`) and Playwright browser automation.
- **Safety Verification**: `OTP_PROVIDER=console`, `BUREAU_PROVIDER=none`, local loopback DB only. Zero real SMS providers, credit bureaus, lenders, or customer records contacted.

---

## 1. Workflow Implementation Reality Check

Per audit rules, actual product capabilities were verified directly from source code rather than marketing copy:

| Business Capability                                               | Actual Repository Implementation Status                                                                                                                                                                                                                        | Verified Verdict                                                                                                                           |
| :---------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------- |
| **Multi-product loan enquiry & deterministic APR offer matching** | **Implemented** (`packages/shared/src/offers.ts`, `offers.service.ts`) — Ranks active `rate_cards` by lowest APR using FOIR (`50%`–`55%`), income/age/tenure bounds, and processing fees.                                                                      | **WORKS for 8 loan products; BROKEN (`0` offers) for Credit Cards (`DEF-006`)**                                                            |
| **Loan application capture & reference generation (`DK...`)**     | **Implemented** (`POST /api/v1/applications`) — Persists encrypted PAN/email/DOB/employer/address + bureau consent in PostgreSQL. **Does NOT transmit applications to external bank/NBFC APIs**; downstream fulfilment is manual staff follow-up via `/admin`. | **BROKEN on repeat enquiry within 30m (`DEF-002`); works on first submission**                                                             |
| **Callback, DSA Partner & Grievance intake**                      | **Implemented** (`POST /callbacks`, `/partners`, `/grievances`) — Persists records to PostgreSQL queues for staff triage. **Zero automated email or non-OTP SMS notifications exist**.                                                                         | **PARTIAL — `HTTP 500` on 81–100 char names (`DEF-005`), consent defects (`DEF-004`), unbacked email/SMS claims (`DEF-009`)**              |
| **OTP verification (`console` & generic `http` webhook)**         | **Implemented** (`otp.service.ts`) — 6-digit CSPRNG, HMAC-SHA-256 storage, 10m TTL, 5 attempts, 3 sends/15m/mobile, 15m HMAC bearer token.                                                                                                                     | **PARTIAL — Replayable token & pre-send quota burn (`DEF-017`); live SMS gateway BLOCKED**                                                 |
| **Credit score check (`/credit-score`)**                          | **Paused / Stubbed** (`ScoreFlow.tsx` shows paused banner; `bureau.provider.ts` throws `503 BUREAU_UNAVAILABLE` when `BUREAU_PROVIDER=none`).                                                                                                                  | **PAUSED BY DESIGN — Static marketing copy contradicts paused state (`DEF-009`)**                                                          |
| **Staff Admin (`admin`, `agent`) & SEO CMS (`seo_manager`)**      | **Implemented** (`/admin/*`, `/seo/*`) — Cookie session auth, RBAC, lead notes/status, queues, lender/rate-card management, SEO landing pages, blogs, marketing CMS.                                                                                           | **PARTIAL — Lockout oracle (`DEF-012`), bulk PAN leak to `agent` (`DEF-003`), RBAC & mobile/collapsed logout gaps (`DEF-015`, `DEF-027`)** |

---

## 2. Journey A — Customer Enquiry & Loan Application Workflow

### 2.1 Test Scenarios Executed

1. **Valid Personal Loan (`₹5,00,000`, `₹80,000` salary) & Home Loan (`₹25,00,000`, `₹1,20,000` salary)**:
   - **Result**: **PASS** (Playwright E2E + API). Customer row created with AES-256-GCM encrypted `mobile_enc` and HMAC `mobile_hash`, `leads` row persisted, 5 APR-ranked `offer_snapshots` generated, `applications` row saved with unique `DK26...` reference number, and both `contact` and `bureau` consents recorded.
2. **Invalid & Incomplete Payloads**:
   - Invalid Indian mobile (`1234567890`), invalid PAN (`ABCDE12345`), underage/overage DOB, negative income, missing required fields, unverified/tampered OTP bearer token, cross-lead IDOR (`leadId` mismatch in token):
   - **Result**: **PASS** (`400 VALIDATION_ERROR` or `401/403` in `public.test.ts` + fresh probes).
3. **Boundary Length Payloads (`85`-char Name, `65`-char City)**:
   - **Result**: **FAIL (`DEF-005`, P1)** — Passes Zod validation (`max(100)` / `max(80)`) and crashes PostgreSQL (`varchar(80)` / `varchar(60)`) with **`HTTP 500`**.
4. **Credit Cards Enquiry (`productSlug: 'credit-cards'`, `tenureMonths: 0`)**:
   - **Result**: **FAIL (`DEF-006`, P1)** — Reproduced even after inserting an active `credit-cards` row directly into `rate_cards`. In `packages/shared/src/offers.ts:69-72`, `matchOffers()` computes `cap = maxPrincipal(budget, midRate, input.tenureMonths)`, and `maxPrincipal()` (`finance.ts:13`) immediately returns `0` whenever `months <= 0`. Every card is rejected (`input.amount > cap`), returning `offers: []` and `maxEligible: 0`. Furthermore, `POST /admin/rate-cards` (`admin/routes.ts:474`) enforces `minTenure: z.number().int().min(1)`, preventing admins from creating `0`-tenure rate cards via the UI.
5. **Duplicate / Repeat Application Within 30 Minutes (`₹3,00,000` -> `₹8,00,000`)**:
   - **Result**: **FAIL (`DEF-002`, P0 — Data Corruption & Silent Drop)**.
   - **Empirical Reproduction Trace**:
     1. Verified customer creates lead `L1` for `personal-loan` (`amount = 300000`), fetches offers (`snapshotAmounts = [300000]`), and submits Application #1 (`DK...A`). `POST /applications` (`public/routes.ts:219-244`) inserts into `applications` **without updating `leads.status`** (which stays `'new'`).
     2. Five minutes later, the same customer starts a second `personal-loan` enquiry for `₹8,00,000`.
     3. `POST /leads` (`public/routes.ts:143-166`) finds `L1` because `status = 'new'` and `created_at > now() - 30m`. It executes `UPDATE leads SET amount = 800000 WHERE id = L1` (**overwriting the historical lead amount attached to Application #1**), checks `hasApplication` (`true`), skips `computeAndSaveOffers()`, and returns `L1`.
     4. `GET /leads/L1/offers` returns the stale `₹3,00,000` offer snapshots!
     5. `POST /applications` (`public/routes.ts:224`) sees `existing` Application #1 on `L1` and returns `200 { referenceNo: App1.reference_no }` — **silently discarding Application #2's new offer choice, employer/income edits, and bureau consent**.

---

## 3. Journey B — Customer Consent Workflow (DPDP Act 2023 Readiness)

| Check                          | Requirement                                 | Actual Behaviour Verified in DB                                                                                                                                                                                                                                                                                                              |                  Verdict                  |
| :----------------------------- | :------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------: |
| **Enquiry OTP Consent**        | Purpose-specific, timestamped, non-assumed  | `StepVerify.tsx:100` requires checkbox (`consent: z.literal(true)` in `leadCreateSchema`). Inserts `consents(purpose='contact', text_version='v1', ip_hash, user_agent, created_at)`.                                                                                                                                                        | **PASS (with bundling caveat `DEF-020`)** |
| **Application Bureau Consent** | Separate purpose-specific consent           | `StepDetails.tsx:150` requires checkbox (`bureauConsent: z.literal(true)`). Inserts `consents(purpose='bureau', text_version='b-2026-11', ip_hash, user_agent, created_at)`.                                                                                                                                                                 |                 **PASS**                  |
| **Callback Request Consent**   | Consent must **never** be silently assumed  | `CallbackForm.tsx` has **no checkbox**, `callbackSchema` has **no `consent` field**, yet `POST /api/v1/callbacks` (`public/routes.ts:291-297`) unconditionally inserts `consents(purpose='contact', text_version='c-2026-11b')`!                                                                                                             |         **FAIL (`DEF-004`, P1)**          |
| **Partner & Grievance Forms**  | Explicit privacy consent for PII collection | `POST /api/v1/partners` and `POST /api/v1/grievances` encrypt and store customer name, mobile, email, and city with **`0` rows inserted into `consents`**.                                                                                                                                                                                   |         **FAIL (`DEF-004`, P1)**          |
| **Optional Marketing Consent** | Must remain separate and optional           | PostgreSQL enum `consent_purpose` (`002_customers.ts:28`) defines `'marketing'`, **but zero frontend checkboxes or API fields implement separate optional marketing consent**. Worse, `StepVerify.tsx:100` bundles `"share my request with chosen partner lenders"` into the mandatory Step 2 contact checkbox before offers are even shown. |         **FAIL (`DEF-020`, P2)**          |
| **Consent Withdrawal**         | Ability to withdraw consent                 | `consents.withdrawn_at` column exists (`002_customers.ts:39`) and `/privacy` states users can withdraw consent, **but zero customer or admin API/UI exists to set `withdrawn_at`**.                                                                                                                                                          |         **FAIL (`DEF-020`, P2)**          |

---

## 4. Journey C — OTP Verification Workflow

- **Isolated Verification Results**:
  - **CSPRNG & Hashing**: `crypto.randomInt(0, 1_000_000)` (`otp.service.ts:37`), stored only as HMAC-SHA-256 (`otpHash(mobile, code)`). Plaintext OTP never touches PostgreSQL.
  - **Production / Development Non-Exposure**: Tested `POST /api/v1/otp/send` in `NODE_ENV=development` with `OTP_ECHO=false` (matching `.env.example`): response body was `{"sent":true,"expiresInSec":600}` (`hasDevCode: false`), and `consoleProvider` (`otp.provider.ts:15-21`) suppresses stdout logging when `NODE_ENV === 'production'`.
  - **Expiry & Attempt Limits**: `10`-minute TTL (`OTP_TTL_MS`) and `5`-attempt cap (`MAX_ATTEMPTS = 5`) verified (`400 OTP_EXHAUSTED` on 6th bad attempt).
  - **Rate Limiting**: Verified both DB per-mobile cap (`3` sends / `15` min -> `429 OTP_RATE_LIMIT`) and Express IP limiter in non-test mode (`[201, 201, 201, 201, 201, 201, 429]` on 7th send).
- **Defects Identified (`DEF-017`, P2)**:
  1. **Replayable Verification**: `verifyOtp()` (`otp.service.ts:67-93`) only sets `consumed_at` inside `consumeChallenge()` when `POST /leads` runs, allowing a single valid OTP code to mint multiple bearer tokens (`[200, 200]` reproduced live) if called before `/leads`.
  2. **Pre-Delivery Quota Burn**: `sendOtp()` (`lines 39-54`) inserts the `otp_challenges` row **before** `await getProvider().deliver(...)`; if an external SMS gateway fails (`502`), the customer's 3-per-15-minute quota is still consumed without rolling back the challenge row.
  3. **Live SMS Provider (`OTP_PROVIDER=http`)**: **BLOCKED** per Safety Rule #14 (no live SMS gateway credentials or real mobile numbers contacted).

---

## 5. Journey D — Staff Admin & SEO Portal Workflow

- **Tested Flows**:
  - Staff login (`POST /admin/auth/login`) sets `dk_staff` `HttpOnly; SameSite=Strict; Path=/api/v1` cookie with 8-hour HMAC session token (`sub`, `role`, `iat`, `exp`) and re-verifies `staff_users.active = true` on every `requireStaff` call (`admin/auth.ts:128`).
  - Expired/tampered cookies return `401 UNAUTHENTICATED`; deactivated staff sessions are immediately rejected on the next API call.
  - Role matrix verified across endpoints:
    - `seo_manager` -> `GET /admin/leads` returns `403 FORBIDDEN`; `/seo/*` returns `200` (`DELETE /seo/landing-pages/:id` returns `403`, admin-only).
    - `agent` -> `/seo/*` returns `403 FORBIDDEN`; `POST /admin/lenders`, `POST /admin/rate-cards`, `GET /admin/leads.csv` return `403 FORBIDDEN`.
- **Defects Identified**:
  - **`DEF-012` (P1 — Lockout Password Oracle)**: After 5 failed logins set `locked_until`, submitting a wrong password returns `401` while submitting the **correct** password returns `423` because `argon2.verify()` runs before the `locked_until` check (`admin/auth.ts:39-43`).
  - **`DEF-003` (P1 — Bulk Plaintext PAN Exposure)**: `agent` receives full decrypted `pan` (`FGHIJ5678K`), `full_name`, and `mobile` in bulk from `GET /admin/queues/credit-score` (`admin/routes.ts:346-358`), whereas `GET /admin/leads/:id` carefully masks PAN (`XXXXXX5678K`).
  - **`DEF-015` (P2 — Missing `requireAdmin` on Lender/Rate-Card Reads)**: `agent` receives `200` on `GET /admin/lenders` and `GET /admin/rate-cards`.
  - **`DEF-016` (P2 — Incomplete Security Audit Trail)**: Successful logins, lead views/edits, lender/rate-card changes, and queue updates write to `audit_log`, **but failed logins, account lockouts, logouts, and SEO CMS mutations (`seo/routes.ts`, `seo/landings.ts`) do not write to `audit_log`** (`seo` only writes content revisions on pages, not location/product/blog deletions).
  - **`DEF-027` (P2 — Missing Logout Buttons)**: Hidden on Admin mobile (`<768px`) and SEO collapsed sidebar.

---

## 6. Journey E — Credit Bureau Integration Architecture

- **Provider Abstraction (`apps/backend/src/modules/public/bureau.provider.ts`)**:
  - Clean `CreditBureauProvider` interface with `disabledProvider` default when `env.BUREAU_PROVIDER === 'none'` (throws `AppError(503, 'BUREAU_UNAVAILABLE', ...)`).
  - Startup config (`config/env.ts:75-80`) refuses to boot if `BUREAU_PROVIDER !== 'none'` without `BUREAU_ENDPOINT` and `BUREAU_API_KEY`.
  - Frontend `ScoreFlow.tsx` (`apps/frontend/src/components/score/ScoreFlow.tsx:6-27`) renders an explicit `"Credit score check paused"` card with no fake score simulation.
- **Defects & Pre-Integration Gaps**:
  - **`DEF-009` (P1)**: Static copy on `/credit-score` (`credit-score/page.tsx:88-99`) and homepage hero (`Hero.tsx:16`) still advertises active free credit score / credit report delivery.
  - **`DEF-045` (P3)**: Before enabling a real bureau (`CIBIL`/`Experian`/`CRIF`), `bureau.provider.ts` needs explicit `AbortSignal.timeout()`, retry/circuit-breaker handling, request/response audit table, and strict redaction of bureau report payloads from Pino error logs.
