# DeepFinServ — Test Execution Report

**Date:** 2026-12-03  
**Environment:** Windows 10 (`Node v20.20.0`, `pnpm 10.28.0`), isolated local PostgreSQL 18 (`dk_test` on `127.0.0.1:55432`), Next.js `16.4.6` production build + `tsup` backend build behind local reverse-proxy (`http://127.0.0.1:3100`), Playwright Chrome & Edge.

---

## 1. Execution Summary Totals (Post-Fix & Post-Formatting)

| Suite / Audit Category                                                             | Total Executed                             | Passed  | Failed | Blocked | Notes                                                                                           |
| ---------------------------------------------------------------------------------- | ------------------------------------------ | ------- | ------ | ------- | ----------------------------------------------------------------------------------------------- |
| **Static TypeScript (`pnpm -r typecheck`)**                                        | 3 packages                                 | **3**   | 0      | 0       | `shared`, `backend`, `frontend`                                                                 |
| **ESLint (`pnpm --filter @dk/frontend lint`)**                                     | 1 suite                                    | **1**   | 0      | 0       | `0` errors, `0` warnings (was 8 errors, 19 warnings)                                            |
| **Prettier (`prettier --check` on QA-modified files)**                             | 36 files                                   | **36**  | 0      | 0       | Pre-existing drift in untouched files documented separately                                     |
| **Shared Unit Tests (`@dk/shared`)**                                               | 15 tests                                   | **15**  | 0      | 0       | EMI, 0% APR, schedules, eligibility, schemas                                                    |
| **Frontend Unit Tests (`@dk/frontend`)**                                           | 6 tests                                    | **6**   | 0      | 0       | Formatting, markdown XSS/`//`, sitemap exclusion, SEO titles                                    |
| **Backend API & DB Integration (`@dk/backend`)**                                   | 42 tests                                   | **42**  | 0      | 0       | `public.test.ts` (17), `admin.test.ts` (12), `seo.test.ts` (13)                                 |
| **Playwright E2E (`e2e/apply.spec.ts`, Desktop + Mobile)**                         | 14 cases (`12` runnable + `2` blocked)     | **12**  | 0      | **2**   | 2 skipped/blocked: paused `/credit-score` bureau submission                                     |
| **Public Route & Security Header Sweep (`qa-reg.mjs`)**                            | 16 routes                                  | **16**  | 0      | 0       | `200 OK`, CSP `frame-ancestors 'none'`, 0 console/page/404 errors                               |
| **Responsive `320px` + Admin/SEO UI + Edge (`qa-reg.mjs`)**                        | 8 checks                                   | **8**   | 0      | 0       | `0px` overflow, `44px` `Exit` link, `403` CRM RBAC, Preview XSS blocked, Edge `200`             |
| **Rate Limiter, Latency, Web Vitals & A11y (`qa-perf-a11y-rl.mjs`)**               | 14 checks                                  | **14**  | 0      | 0       | `[201×6, 429]`, API `5.5–8.5ms`, LCP `36–352ms`, CLS `<=0.0632`, `0` A11y label/alt/h1 issues   |
| **Production Builds (`backend` + `frontend`)**                                     | 2 builds                                   | **2**   | 0      | 0       | Both succeeded after final edits                                                                |
| **External Integrations, Docker Build, Firefox/Safari, Unimplemented CRM Modules** | 10 areas                                   | 0       | 0      | **10**  | Missing credentials/services/daemon/browser binaries or unimplemented features                  |
| **TOTAL (Verification Checks Executed)**                                           | **118 runnable checks** (+ **12 blocked**) | **118** | **0**  | **12**  | `118` passed, `0` failed, `12` explicitly blocked (`2` E2E + `10` external/infra/browser areas) |

> **Honesty & Scope Note:** `admin-auth-incomplete` CRM pages (forgot password, user/RBAC management UI, standalone customers/applications/commissions/audit UI) are **NOT TESTED** because those modules do not exist in the codebase (`ARCHITECTURE_AUDIT.md` §5).
