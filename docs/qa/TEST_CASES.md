# DeepFinServ — Master Test Cases Catalog

**Date:** 2026-12-03  
**Scope:** End-to-end test catalog covering unit/domain math, public web journeys, forms, calculators, Admin CRM, SEO Portal, REST APIs, PostgreSQL/Knex integrity, security, accessibility, SEO, responsive layouts, and compliance.  
**Execution Status Legend:** `PASS` · `FAIL` · `BLOCKED` · `NOT TESTED` · `NOT APPLICABLE`

---

## 1. Financial Calculators & Shared Domain (`packages/shared`)

| ID        | Case                                                                            | Expected Result                                          | Status | Evidence                              |
| --------- | ------------------------------------------------------------------------------- | -------------------------------------------------------- | ------ | ------------------------------------- |
| TC-FIN-01 | Standard EMI (`5,00,000`, `10.49%`, `36` mo)                                    | `Math.round(emi) === 16249`                              | PASS   | `packages/shared/test/shared.test.ts` |
| TC-FIN-02 | Zero interest rate EMI (`1,20,000`, `0%`, `12` mo)                              | `emi === 10000`                                          | PASS   | `packages/shared/test/shared.test.ts` |
| TC-FIN-03 | Boundary principal/rate/tenure (`10,000`, `6%`, `6` mo; `5Cr`, `30%`, `360` mo) | `1696` and `1250172`; invalid `<=0` returns `0`          | PASS   | `packages/shared/test/shared.test.ts` |
| TC-FIN-04 | Yearly repayment amortization schedule                                          | Balance `< 1` at maturity; principal sum `= 5,00,000`    | PASS   | `packages/shared/test/shared.test.ts` |
| TC-FIN-05 | Balance transfer fee break-even                                                 | `worthIt=true` when net saving > 0, `false` otherwise    | PASS   | `packages/shared/test/shared.test.ts` |
| TC-FIN-06 | Prepayment tenure reduction                                                     | `monthsSaved > 20` and `interestSaved > 0`               | PASS   | `packages/shared/test/shared.test.ts` |
| TC-FIN-07 | Eligibility FOIR (`50%` minus existing EMIs) + zero/over-leveraged cases        | `affordableEmi=25000`; `0` when income `0` or EMIs > 50% | PASS   | `packages/shared/test/shared.test.ts` |
| TC-FIN-08 | Offer ranking engine v1 (`apr`, `emi`, income cap)                              | Lowest APR full-amount offer marked `bestMatch`          | PASS   | `packages/shared/test/shared.test.ts` |

---

## 2. Public Website, Forms & Customer Journeys (`apps/frontend` + `apps/backend`)

| ID        | Case                                                                                      | Expected Result                                                                                                                                                            | Status  | Evidence                                                        |
| --------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | --------------------------------------------------------------- |
| TC-PUB-01 | All 16+ public routes render HTTP `200`, 0 console/page errors, 0 broken assets           | `200 OK` on `/`, `/loans*`, `/calculators*`, `/blog`, `/about`, `/contact`, `/partner`, `/grievance`, `/lending-partners`, `/privacy`, `/terms`, `/apply`, `/credit-score` | PASS    | Playwright `qa-reg.mjs` on `:3100`                              |
| TC-PUB-02 | Personal Loan full journey (`/apply?product=personal-loan`)                               | Request -> OTP -> `/leads` -> Offers (`bestMatch`) -> Details -> `DK...` application reference                                                                             | PASS    | Playwright `e2e/apply.spec.ts` (desktop + mobile)               |
| TC-PUB-03 | Home Loan full journey (`/apply?product=home-loan`)                                       | Request -> OTP -> `/leads` -> Offers -> Details -> `DK...` application reference                                                                                           | PASS    | Playwright `e2e/apply.spec.ts` (desktop + mobile)               |
| TC-PUB-04 | Credit Card application tenure validation                                                 | Backend rejects non-zero tenure for `credit-cards` (`422`); UI hides APR/EMI summary on Step 4                                                                             | PASS    | Code verified (`public/routes.ts`, `StepDetails.tsx`)           |
| TC-PUB-05 | Credit Score page paused behavior                                                         | Displays `"Credit Score Check Paused"` & CTA to `/apply`; `noindex` meta set                                                                                               | PASS    | Playwright `e2e/apply.spec.ts` + `qa-reg.mjs`                   |
| TC-PUB-06 | Credit Score online bureau submission E2E                                                 | Submit PAN/mobile/OTP & retrieve bureau report                                                                                                                             | BLOCKED | Intentionally paused in `ScoreFlow.tsx`; `BUREAU_PROVIDER=none` |
| TC-PUB-07 | Callback form valid submission & confirmation (`/contact`)                                | Saves callback + contact consent inside DB transaction; shows confirmation                                                                                                 | PASS    | Playwright `e2e/apply.spec.ts` + `public.test.ts`               |
| TC-PUB-08 | Public form invalid/negative/oversized/honeypot/SQLi/XSS rejection                        | Invalid mobile/DOB/PAN/amount/missing consent -> `422`; malformed JSON -> `400`; `>100kb` -> `413`                                                                         | PASS    | `public.test.ts` + `shared.test.ts`                             |
| TC-PUB-09 | Privacy rule: no PAN/Aadhaar/bank statement in initial enquiry/callback/partner/grievance | Verified across public forms; PAN collected only on Step 4 with explicit bureau consent                                                                                    | PASS    | Static & UI inspection                                          |
| TC-PUB-10 | 404 route handling (`/nonexistent-page-404-qa`)                                           | HTTP `404`, noindex, clean customer copy without dev `/hoh` message                                                                                                        | PASS    | `qa-audit.mjs` + `NotFoundBody.tsx`                             |

---

## 3. Admin CRM & SEO Portal (`apps/frontend` + `apps/backend`)

| ID        | Case                                                                                                 | Expected Result                                                                                           | Status                          | Evidence                                        |
| --------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------- | ----------------------------------------------- |
| TC-ADM-01 | Unauthenticated `/admin/*` access blocked                                                            | API returns `401`; UI redirects to `/admin/login`                                                         | PASS                            | `admin.test.ts`                                 |
| TC-ADM-02 | Staff login, `HttpOnly`/`SameSite=Strict` cookie, lockout after 5 failures                           | Lockout enforces `423` on valid password without leaking lock state on invalid passwords                  | PASS                            | `admin.test.ts`                                 |
| TC-ADM-03 | CSRF protection on cookie writes                                                                     | Cross-origin `Origin` or `Sec-Fetch-Site: cross-site` returns `403`                                       | PASS                            | `admin.test.ts` + `middlewares/auth.ts`         |
| TC-ADM-04 | Role isolation: `seo_manager` blocked from `/api/v1/admin/*` (except `/auth`)                        | Returns `403 Forbidden` on `/admin/leads`, `/summary`, `/queues`, `/lenders`, `/rate-cards`, `/leads.csv` | PASS                            | `admin.test.ts` + `qa-reg.mjs`                  |
| TC-ADM-05 | Role isolation: `agent` blocked from `/api/v1/seo/*`, `/leads.csv`, `/lenders`, `/rate-cards` writes | Returns `403 Forbidden`                                                                                   | PASS                            | `admin.test.ts` + `seo.test.ts`                 |
| TC-ADM-06 | Lead list & CSV mobile masking; unmasked lead detail with `view_pii` audit                           | List & CSV show `XXXXXX\d{4}`; no `tel:` link in list; detail logs `view_pii` in `audit_log`              | PASS                            | `admin.test.ts` + `qa-reg.mjs`                  |
| TC-ADM-07 | Lead status update, assignment (`assignToMe`), & note timeline                                       | Persists `lead_notes` & `audit_log` history                                                               | PASS                            | `admin.test.ts`                                 |
| TC-ADM-08 | Lender CRUD + magic-byte logo upload + `public/lenders/:id/logo`                                     | SVG/fake PNG -> `422`; `>200KB` -> `413`; valid PNG served publicly                                       | PASS                            | `admin.test.ts`                                 |
| TC-ADM-09 | Admin forgot-password / self-service user/role management / commission / audit log UI                | Not implemented in current product codebase                                                               | NOT TESTED (Incomplete feature) | `ARCHITECTURE_AUDIT.md` §5                      |
| TC-SEO-01 | Blog draft/publish lifecycle & public slug visibility                                                | Draft returns `404` publicly; published returns `200`                                                     | PASS                            | `seo.test.ts`                                   |
| TC-SEO-02 | Page CMS draft vs published separation                                                               | Draft updates hidden publicly until `POST /seo/pages/publish`                                             | PASS                            | `seo.test.ts`                                   |
| TC-SEO-03 | SEO Landings CRUD, thin-content gate, publish/unpublish, duplicate with links                        | Publish validates metadata & thin content; duplicate preserves `faqs` & `internalLinks`                   | PASS                            | `seo.test.ts`                                   |
| TC-SEO-04 | HTML/Markdown/Preview XSS sanitization                                                               | Strips `<script>`, `on*=`, `javascript:`, `//evil.example`, unsafe `<img>`                                | PASS                            | `seo.test.ts`, `frontend.test.ts`, `qa-reg.mjs` |

---

## 4. Database, Security, SEO, Responsive, Performance, A11y & Integrations

| ID         | Case                                                                    | Expected Result                                                                           | Status  | Evidence                                         |
| ---------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------- | ------------------------------------------------ |
| TC-DB-01   | Migrations (`001`–`008`), rollbacks, seeds & constraints                | Clean rollback-to-zero, re-migrate, seed, and schema/FK integrity on PG 18                | PASS    | `DATABASE_TEST_REPORT.md`                        |
| TC-SEC-01  | OTP pre-verification bypass blocked (`POST /otp/send`)                  | No `leadId`/`leadToken`/consent/score row created before `/otp/verify`                    | PASS    | `public.test.ts`                                 |
| TC-SEC-02  | Rate limiting enforcement with `OTP_ECHO=true`                          | `otpLimiter` enforces `429` on 7th request in `development` mode                          | PASS    | `qa-perf-a11y-rl.mjs`                            |
| TC-SEC-03  | Invalid UUID / query parameter error handling                           | Returns `404` / `422` cleanly; zero `500` DB/Zod leaks                                    | PASS    | `public.test.ts`, `admin.test.ts`, `seo.test.ts` |
| TC-RWD-01  | 10 viewport responsive check (`320px`–`1920px`)                         | Zero horizontal overflow; `ProductTabs` & `Exit` mobile touch target compliant at `320px` | PASS    | `qa-reg.mjs`, `e2e/apply.spec.ts`                |
| TC-PERF-01 | TTFB, FCP, LCP, CLS, API response latency, bundle size                  | TTFB `7–16ms`, FCP/LCP `<=296ms`, CLS `<=0.063`, API `<17ms`, JS `1108 KB`                | PASS    | `qa-perf-a11y-rl.mjs`                            |
| TC-A11Y-01 | WCAG 2.2 AA contrast, landmarks, skip link, input/button labels         | 0 contrast violations on `/`, skip link works, 0 unlabeled inputs/buttons                 | PASS    | `qa-audit.mjs` + `qa-perf-a11y-rl.mjs`           |
| TC-INT-01  | MSG91 SMS, Credit Bureau (CIBIL/Experian), RuLoans/Lender APIs, GTM/GSC | Sandbox/live credentials absent locally                                                   | BLOCKED | `INTEGRATION_TEST_REPORT.md`                     |
| TC-BRW-01  | Chromium (Chrome), Microsoft Edge                                       | Render `200`, flows functional                                                            | PASS    | `qa-reg.mjs`                                     |
| TC-BRW-02  | WebKit / Safari & Firefox                                               | Local WebKit binary version mismatch (`2370` vs `2388`); Firefox not installed            | BLOCKED | `qa-audit-output.txt`                            |
