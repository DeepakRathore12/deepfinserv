# DeepFinServ — Backend REST API Test Report

**Date:** 2026-12-03  
**Framework:** Express `5.3.0`, Zod `4.6.7`, Supertest + Vitest `5.1.0` against isolated PostgreSQL 18 (`dk_test:55432`)  
**Scope:** All implemented `/api/v1/*` endpoints across `public`, `admin`, and `seo` routers.

---

## 1. Execution Summary

- **Automated Backend Suite:** `pnpm --filter @dk/backend test` -> **3 test files, 42 tests, 42 PASSED, 0 FAILED** (up from 36 passed / 2 failed at baseline).
- **Live HTTP/Browser Regression Probes:** Verified rate limiting (`[201×6, 429]`), latency (`4.3 ms–16.3 ms`), error shape consistency (`{ error: { code, message, fields? } }`), and status semantics across valid/invalid requests.

---

## 2. Endpoint Coverage & Verification Matrix

### 2.1 Public Endpoints (`/api/v1`)

| Method & Path                                 | Valid Status | Validation / Error Checks Verified                                                                                                                             | Auth               | Status   |
| --------------------------------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | -------- |
| `GET /health`                                 | `200`        | Returns `{ status: 'ok' }`; `4.9 ms` avg                                                                                                                       | Public             | **PASS** |
| `GET /products`                               | `200`        | Live min APR from active rate cards (`personal-loan: 10.49`, `credit-cards` omitted); `16.3 ms`                                                                | Public             | **PASS** |
| `GET /lenders`                                | `200`        | Returns 4 active non-sample/dev lenders with `logoPath`, `showOnHome`, `displayOrder`; `4.3 ms`                                                                | Public             | **PASS** |
| `GET /lenders/:id/logo`                       | `200`        | Invalid UUID -> `404`; valid PNG bytes + `immutable` + `CORP: cross-origin`                                                                                    | Public             | **PASS** |
| `POST /otp/send`                              | `201`        | Bad mobile -> `422`; resend `<30s` -> `429`; 7th IP req (dev) -> `429`; **never** issues lead/consent pre-verify                                               | Rate-limited       | **PASS** |
| `POST /otp/verify`                            | `200`        | Wrong code -> `400`; 5+ tries -> `429`; returns single-use `verificationToken`                                                                                 | Rate-limited       | **PASS** |
| `POST /leads`                                 | `201`        | Wrong OTP purpose/replay -> `401`; `consentContact: false` -> `422`; invalid tenure/card tenure -> `422`; updates `'new'` lead <30m & clears un-applied offers | Verified token     | **PASS** |
| `GET /leads/:id/offers`                       | `200`        | Missing token -> `401`; other lead token -> `403`; deterministic snapshots + `sort=apr\|emi\|amount`                                                           | `Bearer leadToken` | **PASS** |
| `POST /applications`                          | `201`        | Cross-lead `offerId` -> `422`; idempotent per lead with `.forUpdate()` lock; encrypts PAN/DOB/name/email                                                       | `Bearer leadToken` | **PASS** |
| `POST /credit-score/requests`                 | `201`        | Requires `'score'` verification token + `consentBureau: true`; returns `advisor_review` (`CS...`)                                                              | Verified token     | **PASS** |
| `POST /callbacks`                             | `201`        | Transactional insert + consent; honeypot `website` rejected `422`                                                                                              | Rate-limited       | **PASS** |
| `POST /partners`                              | `201`        | Validates profession/experience enums; encrypts PII                                                                                                            | Rate-limited       | **PASS** |
| `POST /grievances`                            | `201`        | Generates `GR...` ticket with 30-day `due_at`; `>100kb` payload -> `413`; malformed JSON -> `400`                                                              | Rate-limited       | **PASS** |
| `GET /blogs` & `GET /blogs/:slug`             | `200`        | Hides drafts (`404`); `page=abc` -> `422`; `6.6 ms`                                                                                                            | Public             | **PASS** |
| `GET /page-seo` & `GET /page-content`         | `200`        | Serves published CMS metadata/copy (`8.8 ms`)                                                                                                                  | Public             | **PASS** |
| `GET /seo-landings` & `/seo-landings/by-path` | `200`        | Hides drafts (`404`); missing/invalid `path` -> `422`                                                                                                          | Public             | **PASS** |

### 2.2 Admin CRM Endpoints (`/api/v1/admin`)

| Method & Path                                                                       | Role                                                            | Verified Behavior                                                                                                                                          | Status   |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `POST /auth/login`, `/logout`, `GET /auth/me`                                       | Public / Staff                                                  | `401` on unknown email or wrong password (identical body); `423` on locked account only after valid password; `HttpOnly` + `SameSite=Strict` cookie        | **PASS** |
| `GET /summary`                                                                      | `admin \| agent`                                                | Returns dashboard counts; `seo_manager` -> `403`; unauth -> `401`                                                                                          | **PASS** |
| `GET /leads`, `GET /leads/:id`, `PATCH /leads/:id`                                  | `admin \| agent`                                                | List masks mobile (`XXXXXX\d{4}`); bad `status` -> `422`; invalid UUID -> `404`; detail audits `view_pii`; patch logs `lead_notes`; `seo_manager` -> `403` | **PASS** |
| `GET /leads.csv`                                                                    | `admin` only                                                    | `agent` & `seo_manager` -> `403`; masks mobile (`XXXXXX\d{4}`), neutralizes CSV formula prefixes, omits PAN/DOB                                            | **PASS** |
| `GET /queues/:queue`, `PATCH /queues/:queue/:id`                                    | `admin \| agent`                                                | Invalid UUID -> `404`; `seo_manager` -> `403`; updates grievance resolution + audit                                                                        | **PASS** |
| `GET/POST/PUT /lenders`, `PUT/DELETE /lenders/:id/logo`, `GET/POST/PUT /rate-cards` | `admin` write (`agent` read lenders/cards, `seo_manager` `403`) | Validates `aprMax >= aprMin`, `23505` -> `409`, `23503` -> `422`, magic-byte logo check, invalid UUID -> `404`                                             | **PASS** |

### 2.3 SEO Portal Endpoints (`/api/v1/seo`)

| Method & Path                                                                               | Role                   | Verified Behavior                                                                                                                                                    | Status   |
| ------------------------------------------------------------------------------------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `GET /summary`                                                                              | `admin \| seo_manager` | `agent` -> `403`; returns blog, page, landing counts (`indexedPages: null` disclosed honestly)                                                                       | **PASS** |
| `GET/POST/PUT/DELETE /blogs`                                                                | `admin \| seo_manager` | Slug uniqueness `409`; invalid UUID -> `404`; `https?://` URL validation                                                                                             | **PASS** |
| `GET /pages`, `GET/PUT /pages/document`, `POST /pages/publish`, `/revert`, `PUT /pages`     | `admin \| seo_manager` | Missing `path` -> `422`; unknown path -> `404`; transactional publish/sync to `page_seo`; `agent` -> `403`                                                           | **PASS** |
| `GET/POST/PUT/DELETE /products`, `/locations*`, `/landings*`, `bulk`, `status`, `duplicate` | `admin \| seo_manager` | Invalid query -> `422`; invalid UUID -> `404`; sanitizes HTML; rejects thin doorway location pages on publish; duplicate preserves `internalLinks`; `agent` -> `403` | **PASS** |

---

## 3. Contract Notes & Unimplemented Endpoints

- Error status conventions intentionally use `422` for validation failures, `400` for malformed JSON / business-rule rejections (`badRequest`), `404` for missing records/malformed UUIDs, `409` for unique conflicts, `423` for account lockout, and `429` for rate limits.
- Dedicated Admin CRM APIs for self-service forgot-password, user creation/deactivation, commission payouts, and audit-log listing are **not implemented** in this codebase (`NOT TESTED`).
