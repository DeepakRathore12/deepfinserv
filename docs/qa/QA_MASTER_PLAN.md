# DeepFinServ — QA Master Plan

**Date:** 2026-12-03  
**Prepared by:** Independent QA & Engineering Audit Team  
**Workspace:** `c:\Users\ATM-16\Desktop\dk-finance\dk-finance`  
**Target Domain / Market:** DeepFinServ (`deepfinserv.in`), Pan-India Loan Distribution & Financial Services Platform (DSA)

---

## 1. Purpose & Objectives

Execute a comprehensive, evidence-based end-to-end quality, security, financial compliance, SEO, performance, accessibility, database, API, responsive, and release-readiness audit of the DeepFinServ platform (`apps/frontend`, `apps/backend`, `packages/shared`, and `infra/`).

Every finding and test result in this engagement uses strict evidence-backed statuses:

- **PASS:** Executed and verified directly against code, tests, build artifacts, API responses, or live browser DOM/screenshots.
- **FAIL:** Executed and reproduced defect or broken contract.
- **BLOCKED:** Cannot be verified or completed due to missing external credentials, stopped/unavailable external service, or business/legal sign-off requirement.
- **NOT TESTED:** Out of immediate execution scope or skipped with explicit reason.
- **NOT APPLICABLE:** Feature or check does not apply to the current architecture.

---

## 2. System Scope

### 2.1 Implemented Applications & Packages

| Component                            | Path                                                  | Stack                                                                                                                          |
| ------------------------------------ | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Public Site + Admin CRM + SEO Portal | `apps/frontend`                                       | Next.js `16.4.6` (App Router), React `19.3.1`, TypeScript `5.9.3`, Tailwind CSS v4, RHF + Zod                                  |
| REST API + Database Layer            | `apps/backend`                                        | Node.js (target `>=22`), Express `5.3.0`, TypeScript, Knex `3.3.0`, PostgreSQL (`pg`), `argon2`, `helmet`, `pino`, Zod `4.6.7` |
| Shared Domain Logic & Validation     | `packages/shared`                                     | TypeScript, Zod `4.6.7` (EMI/eligibility math, product catalogue, offer engine, page content defaults, landing schemas)        |
| Infrastructure & Deployment          | `infra/`, `docker-compose*.yml`, `.github/workflows/` | Docker, Nginx, Certbot SSL, PM2 (`ecosystem.config.cjs`), AWS SSM + RDS scripts                                                |

### 2.2 Public Surface in Scope

- Homepage (`/`)
- Loans Hub (`/loans`) and 9 Product Pages (`/loans/[product]`, including Personal Loan and Home Loan)
- Dynamic SEO Product × Location Landing Pages (`/[product]/[[...location]]`)
- Calculators (`/calculators/emi`, `/calculators/eligibility`, `/calculators/balance-transfer`, `/calculators/prepayment`)
- Lead Application Wizard (`/apply`)
- Credit Score Page (`/credit-score`)
- Blog Index (`/blog`) and Blog Post Detail (`/blog/[slug]`)
- Informational & Legal Pages (`/about`, `/contact`, `/lending-partners`, `/partner`, `/grievance`, `/privacy`, `/terms`)
- SEO Endpoints (`/robots.txt`, `/sitemap.xml`) and 404 Page (`not-found.tsx`)

### 2.3 Authenticated Staff Surfaces in Scope

- **Admin CRM (`/admin`):** `/admin/login`, `/admin` (overview), `/admin/leads`, `/admin/leads/[id]`, `/admin/lenders`, `/admin/rate-cards`, `/admin/queues/[queue]` (`callbacks`, `partners`, `grievances`, `scores`)
- **SEO Portal (`/seo`):** `/seo/login`, `/seo`, `/seo/pages`, `/seo/pages/edit`, `/seo/landings`, `/seo/landings/new`, `/seo/landings/[id]`, `/seo/blogs`, `/seo/blogs/[id]`, `/seo/products`, `/seo/locations`, `/seo/media`, `/seo/analytics`, `/seo/sitemap`, `/seo/settings`

---

## 3. Test Environments & Data Safety Rules

1. **Production / Staging DB Protection:** `apps/backend/.env` points `DATABASE_URL` to a remote staging database instance (`[REDACTED_DATABASE_HOST]`). No destructive commands, migrations, rollbacks, test seeds, or automated test suites may run against that database.
2. **Isolated Local Test DB:** `apps/backend/tests/global-setup.ts` uses `TEST_DATABASE_URL ?? 'postgres://dk:dk@localhost:5432/dk_test'` and calls `migrate.rollback(undefined, true)`. An isolated ephemeral local PostgreSQL 18 instance (from `C:\Program Files\PostgreSQL\18\bin` initialized in a temporary directory) will be used strictly for isolated backend API/DB testing without touching remote staging data.
3. **External Services:** MSG91 SMS (`OTP_PROVIDER`), Credit Bureau (`BUREAU_PROVIDER=none`), Google Tag Manager / GA4, Google Search Console, and external lender APIs lack sandbox/production credentials in this environment and are tested for contract/fallback behavior or marked **BLOCKED** where live integration is required.
4. **No PII or Secret Exposure:** Reports redact all keys, credentials, cookies, tokens, and personal data.

---

## 4. Phased QA Execution Strategy

| Phase       | Activity                                             | Primary Tools / Artifacts                                                                            |
| ----------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Phase 1     | Repository & Architecture Audit                      | Static inspection of all source, config, migration, infra files -> `ARCHITECTURE_AUDIT.md`           |
| Phase 2     | Baseline Static & Build Checks                       | `prettier --check`, `tsc --noEmit`, `eslint`, `pnpm audit`, `vitest`, `next build`, `tsup`           |
| Phase 3     | Responsive & Visual Testing                          | Playwright Chromium across 10 viewports (`320`–`1920px`), overflow, touch targets, layout checks     |
| Phase 4–6   | Customer Journeys, Forms & Calculators               | Unit math checks (`packages/shared`), form validation/edge cases, E2E apply/callback journeys        |
| Phase 7–9   | Admin CRM, SEO Portal, Backend API & PostgreSQL/Knex | Supertest + isolated Postgres (`public`, `admin`, `seo`, RBAC, migrations/rollbacks, transactions)   |
| Phase 10–11 | Security & Financial Compliance Audit                | OWASP Top 10 checks, XSS/CSRF/IDOR/RBAC verification, RBI Digital Lending & DPDP Act 2023 check      |
| Phase 12–14 | SEO, Performance & Accessibility Audit               | Metadata, canonicals, JSON-LD, sitemap/robots, bundle/TTFB analysis, WCAG 2.2 AA DOM/contrast checks |
| Phase 15–17 | Cross-Browser, Defect Triage & Fix Verification      | Chromium + WebKit/Edge tests, P0–P3 defect fixes, new automated tests, full regression run           |
| Phase 18–19 | Reporting & Release Sign-Off                         | All 17 reports under `/docs/qa/` + final release recommendation                                      |

---

## 5. Defect Severity & Release Gate Criteria

### 5.1 Severity Definitions

- **P0 (Critical):** Authentication/OTP bypass, cross-role data breach, unauthenticated PII access, data corruption, production outage.
- **P1 (High):** Broken primary loan journey, unmasked PII exposure violating policy, XSS, missing DB transactions/locking on financial workflows, serious security gap, broken lint/build gate.
- **P2 (Medium):** API 500s on invalid UUID/query params, incomplete input validation, broken non-critical UI styles/controls, SEO metadata/robots defects, formatting drift.
- **P3 (Low):** Minor visual/UX polish, dead code, leftover dev artifacts, documentation mismatches.

### 5.2 Release Acceptance Gate

Production deployment is **NOT RECOMMENDED** unless all of the following are satisfied:

1. Zero unresolved **P0** defects.
2. Zero unresolved **P1** security, calculation, or data-integrity defects.
3. Frontend build, backend build, TypeScript, lint, and automated regression tests pass.
4. All mandatory compliance disclosures, legal page readiness, business contact details, and external integration credentials are either verified or explicitly surfaced as release blockers.
