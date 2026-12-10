# DeepFinServ — Security Audit Report

**Date:** 2026-12-03  
**Reference Standard:** OWASP Top 10 (2021) & OWASP ASVS L2 Controls  
**Scope:** `apps/backend`, `apps/frontend`, `packages/shared`, `infra/`, and dependency graph.

---

## 1. Executive Summary

Two **P0 Critical** vulnerabilities (an unverified OTP bypass in `POST /api/v1/otp/send` and missing role isolation on `/api/v1/admin/*` allowing `seo_manager` to decrypt customer PII) and several **P1 High** hardening issues (unmasked mobiles in lead lists/CSVs, XSS gaps in landing preview & sanitizer, rate-limiter bypass on `OTP_ECHO=true`, missing CSP, non-atomic auth lockout timing, missing `COOKIE_SECURE` production guard) were identified through source inspection and live proof-of-concept exploitation against the isolated stack. All code-level P0/P1 security vulnerabilities were **remediated and re-verified** with automated tests.

---

## 2. OWASP Control Review & Verification Matrix

| Area                              | Control / Check                                                | Baseline Status        | Post-Fix Status           | Evidence / Details                                                                                                                                                                                                                       |
| --------------------------------- | -------------------------------------------------------------- | ---------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A01 Broken Access Control**     | Role enforcement on `/api/v1/admin/*`                          | **FAIL (P0)**          | **PASS**                  | `seo_manager` could read/decrypt leads & queues (`200`). Fixed via `requireCrmStaff` (`admin \| agent`); `seo_manager` now receives `403`. (`admin.test.ts`, `qa-reg.mjs`)                                                               |
| **A01 IDOR**                      | Lead offers & application ownership                            | **PASS**               | **PASS**                  | `requireLeadToken` compares signed HMAC token `lid` with `:id`; cross-lead offers return `403`, cross-lead `offerId` rejected (`422`). (`public.test.ts`)                                                                                |
| **A02 Cryptographic Failures**    | Encryption at rest & blind indexing                            | **PASS**               | **PASS**                  | Mobiles, PAN, DOB, email, full name encrypted with AES-256-GCM (`12`-byte random IV + auth tag); keyed HMAC-SHA256 `lookupHash` used for lookup.                                                                                         |
| **A02 PII Masking**               | Admin lead list & CSV mobile masking                           | **FAIL (P1)**          | **PASS**                  | `GET /admin/leads` and `GET /admin/leads.csv` leaked raw mobiles; restored `maskMobile()` (`XXXXXX\d{4}`). (`admin.test.ts`)                                                                                                             |
| **A03 Injection (SQLi)**          | Parameterized Knex queries & enum validation                   | **PASS (Partial 500)** | **PASS**                  | No unsafe SQL string interpolation found; invalid enum (`' OR 1=1 --`) previously returned DB `500`, now validated by Zod -> `422`.                                                                                                      |
| **A03 Injection (XSS)**           | Landing HTML sanitizer, Markdown, Shared Zod & Preview         | **FAIL (P1)**          | **PASS**                  | Added client `sanitizePreviewHtml`, hardened `sanitizeLandingHtml` (`//`, comments, `<script>`), restricted Zod URLs and Markdown links. (`seo.test.ts`, `frontend.test.ts`, `qa-reg.mjs`)                                               |
| **A04 Insecure Design**           | OTP verification before lead/consent/score creation            | **FAIL (P0)**          | **PASS**                  | Removed pre-OTP lead/consent/score writes from `POST /otp/send`. (`public.test.ts`)                                                                                                                                                      |
| **A05 Misconfiguration**          | Body limit, CSP, production env assertions, headers            | **FAIL (P1)**          | **PASS**                  | Reduced Express JSON limit from `500kb` to `100kb`; added `Content-Security-Policy` in `next.config.ts`; enforced `COOKIE_SECURE=true` in production.                                                                                    |
| **A05 Secrets in Git**            | Check `.gitignore` & committed files                           | **PASS (Caveat)**      | **PASS (Caveat)**         | `.env` / `.env.*` ignored; `apps/backend/.env` is untracked locally. `tools-svg.py` & `postgres.log` tracked/present in root should be removed before release.                                                                           |
| **A06 Vulnerable Deps**           | `pnpm audit` (`709` dependencies)                              | **FAIL (P2)**          | **PARTIAL (Documented)**  | 1 Critical (`cross-spawn <7.1.0` via `argon2>cross-env` build/dev tree), 2 Moderate (`minimatch` via `eslint-config-next`). Neither is invoked dynamically in production runtime handlers, but lockfile override/upgrade is recommended. |
| **A07 Authentication**            | Argon2id, `HttpOnly`/`SameSite=Strict` cookies, lockout timing | **FAIL (P1)**          | **PASS**                  | Password verified BEFORE checking `locked_until` (eliminates email/lockout oracle on wrong passwords), atomic SQL failure increment. (`admin.test.ts`)                                                                                   |
| **A07 Brute-Force / Rate Limits** | Express & Nginx rate limiting                                  | **FAIL (P1)**          | **PASS (Cluster Caveat)** | Removed `OTP_ECHO=true` skip (`qa-perf-a11y-rl.mjs` confirmed `429`); in-memory store caveat remains if deploying PM2 `instances: 2` instead of Docker + Nginx `limit_req`.                                                              |
| **A08 File Upload Safety**        | Lender logo upload validation                                  | **PASS**               | **PASS**                  | Sniffs actual magic bytes (PNG/JPEG/WebP only), `200 KB` max, blocks SVG/XSS scripts. (`admin.test.ts`)                                                                                                                                  |
| **A09 Logging & Monitoring**      | PII redaction in `pino` logger                                 | **PASS (Caveat)**      | **PASS (Caveat)**         | `logger.ts` redacts `authorization`, `cookie`, `password`, `pan`, `mobile`, `email`, `dob`; dev `console` OTP logs masked last-4 (`XXXXXX1234`) and `OTP_PROVIDER=console` is refused in production.                                     |

---

## 3. Remaining Security Recommendations Before Production

1. Resolve transitive `pnpm audit` advisories (`cross-spawn` via lockfile override or `argon2` update; `minimatch` via `eslint-config-next` update).
2. Remove `apps/frontend/next.config.ts` `'unsafe-inline'` in `script-src` only when migrating GTM + Next.js RSC hydration to per-request nonce middleware; current CSP still enforces `frame-ancestors 'none'`, `object-src 'none'`, and `base-uri 'self'`.
3. If running `ecosystem.config.cjs` PM2 cluster mode (`instances: 2`), back `express-rate-limit` with Redis (or keep Nginx edge `limit_req` active as the primary cluster-wide limiter).
4. Enforce `DATABASE_SSL=true` in production `.env` for AWS RDS (`infra/docker/backend.Dockerfile` downloads `global-bundle.pem`—pin checksum or bake from verified package).
