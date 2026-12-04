# DeepFinServ — PostgreSQL & Knex Database Test Report

**Date:** 2026-12-03  
**Engine:** PostgreSQL 18 (isolated ephemeral instance on `127.0.0.1:55432`, DB `dk_test`) + Knex `3.3.0`  
**Safety Compliance:** Zero destructive tests or test writes executed against remote staging RDS in `apps/backend/.env`.

---

## 1. Schema & Migration Verification

All 8 migration files (`001_core.ts` through `008_seo_landings.ts`) were verified via `apps/backend/tests/global-setup.ts` (`migrate.rollback(undefined, true)` -> `migrate.latest()` -> `seedProducts()` -> `seedSamples()`):

| Migration               | Tables Created                                                                                                                  | Key Constraints & Indexes Verified                                                                               | Status   |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------- |
| `001_core.ts`           | `staff_users`, `lenders`, `rate_cards`, `audit_log`                                                                             | UUID PKs (`gen_random_uuid()`), unique `staff_users.email`, unique `lenders.name`, `rate_cards.lender_id` FK     | **PASS** |
| `002_customers.ts`      | `customers`, `otp_challenges`, `consents`                                                                                       | `customers.mobile_hash` unique, `consents.customer_id` FK (`SET NULL`), OTP `mobile_hash` + `expires_at` indexes | **PASS** |
| `003_leads.ts`          | `leads`, `offer_snapshots`, `applications`, `lead_notes`                                                                        | `lead_status` enum, `applications.lead_id` unique (1 application per lead), `applications.reference_no` unique   | **PASS** |
| `004_requests.ts`       | `callbacks`, `credit_score_requests`, `partner_applications`, `grievances`                                                      | `queue_status` enum, unique `reference_no` / `ticket_no`, `due_at` index                                         | **PASS** |
| `005_lender_logos.ts`   | Alters `lenders`                                                                                                                | Binary `logo` (`bytea`), `logo_mime`, `logo_updated_at`, `show_on_home`, `display_order`                         | **PASS** |
| `006_seo_content.ts`    | `blog_posts`, `page_seo`                                                                                                        | Unique `blog_posts.slug`, `page_seo.path` PK, `author_staff_id`/`updated_by` FKs                                 | **PASS** |
| `007_page_documents.ts` | `page_documents`                                                                                                                | `path` PK, JSONB `draft`/`published`; seeds 11 default page docs & syncs `page_seo`                              | **PASS** |
| `008_seo_landings.ts`   | `seo_products`, `seo_locations`, `seo_landing_pages`, `seo_landing_faqs`, `seo_landing_internal_links`, `seo_landing_revisions` | `CASCADE` deletes from parent landing page; unique `path`; partial/location uniqueness rules                     | **PASS** |

---

## 2. Database Integrity, Concurrency & Transaction Fixes

1. **Rollback & Re-Migrate Verification:** Cleanly rolled back all 8 migrations to empty schema and re-applied forward with seed data in `global-setup.ts` on every `vitest` run (`42/42` backend tests passed).
2. **Row Locking & Atomicity Fixes Applied:**
   - `otp.service.ts`: `verifyOtp` uses `.forUpdate()` inside `db.transaction`; `consumeVerification` atomically updates `WHERE verified_at IS NOT NULL AND consumed_at IS NULL RETURNING ...` preventing OTP replay races.
   - `public/routes.ts`: Added `.forUpdate()` on `leads` in `POST /leads` and `POST /applications`; wrapped `POST /callbacks` + `recordConsent` in `db.transaction` so consent cannot drift from callback persistence.
   - `seo/routes.ts` & `seo/landings.ts`: Wrapped `ensurePageDocuments` (`onConflict('path').ignore()`), `POST /pages/publish`, `PUT /pages`, `POST /landings/bulk`, `PATCH /landings/:id/status`, and `POST /landings/:id/duplicate` in `db.transaction`.
   - `admin/auth.ts`: Replaced read-then-write `failed_logins` increment with atomic SQL `CASE WHEN failed_logins + 1 >= ...` update.
3. **Invalid Input & SQL Injection Resilience:**
   - Knex parameterized bindings are used everywhere; no user input reaches `knex.raw` unsafely.
   - Added explicit UUID validation on all 18 `:id`/`:stateId` handlers (`notFound` `404` instead of PG `22P02` `500`), Zod enum check on `GET /admin/leads?status` (`422` instead of PG `enum_in` `500`), and specific PG `'23505'`/`'23503'` handling -> `409`/`422`.

---

## 3. Remaining Database Risks & Recommendations

- **Query Performance & Indexes:** Public lists and admin pagination run in `4–17 ms` on test data; as `leads` and `audit_log` scale into hundreds of thousands of rows, add composite indexes `(status, created_at desc)` on `leads` and `(entity, entity_id, created_at desc)` on `audit_log`.
- **Backup Strategy:** `infra/scripts/backup-db.sh` applies only to Docker local DB; for **AWS RDS**, verify automated backup retention (`>= 7` days), Multi-AZ, and KMS/off-site escrow of `DATA_ENCRYPTION_KEY` (encrypted PII dumps are unrecoverable without the exact 32-byte key).
