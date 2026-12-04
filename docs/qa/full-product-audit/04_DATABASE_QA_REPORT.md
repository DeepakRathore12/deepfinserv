# 04 — Database QA Report

- **Audit Date**: 2026-12-04
- **Database Engine**: PostgreSQL `18` (isolated disposable local cluster initialized via `initdb` on `127.0.0.1:55432`, torn down post-audit; Knex.js `3.1.0` + `pg` `8.16.0`).
- **Safety Compliance**: **ZERO** connections to staging or production RDS. All `.env` files (`apps/backend/.env`, `.env.example`, etc.) verified byte-for-byte unchanged via SHA-256 before and after testing.

---

## 1. Complete Schema & Migration Inventory (26 Application Tables, 8 Migrations)

_(Note: `docs/database.md` is stale and documents only 17 tables from migrations `001–006`; live schema inspection on PostgreSQL `18` confirmed **26 application tables (+ 2 Knex metadata tables), 55 indexes, and 30 foreign key constraints** — `DEF-039`.)_

| Migration File        | Tables Created / Altered                                                                                                            | Purpose                                                                                              | Rollback (`down()`) Verified?                                                                                                                                         |
| :-------------------- | :---------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `001_core.ts`         | `products`, `lenders`, `rate_cards`, `pincode_directory`                                                                            | Product catalogue, regulated lenders, underwriting rate cards, pincodes.                             | Yes (clean `dropTableIfExists` + `DROP TYPE`).                                                                                                                        |
| `002_customers.ts`    | `customers`, `otp_challenges`, `consents`                                                                                           | AES-GCM encrypted customer PII, HMAC blind indexes, OTP challenges, DPDP consent ledger.             | Yes.                                                                                                                                                                  |
| `003_leads.ts`        | `staff_users`, `leads`, `offer_snapshots`, `applications`                                                                           | Staff accounts, loan leads, top-5 APR snapshots, full loan applications.                             | Yes.                                                                                                                                                                  |
| `004_requests.ts`     | `credit_score_requests`, `callbacks`, `partner_applications`, `grievances`                                                          | Inbound operational queues and grievance redressal tickets.                                          | Yes.                                                                                                                                                                  |
| `005_admin.ts`        | `lead_notes`, `audit_log`                                                                                                           | Staff CRM lead notes and append-only audit log (`bigIncrements`).                                    | Yes.                                                                                                                                                                  |
| `006_seo_cms.ts`      | `page_seo`, `blog_posts`                                                                                                            | Static route SEO overrides and Markdown blog articles.                                               | Yes.                                                                                                                                                                  |
| `007_cms_workflow.ts` | `page_content`, `page_content_revisions` + alters `staff_role` (`seo_manager`), `blog_posts`                                        | Draft/published JSONB page documents and revision history.                                           | **Partial (`DEF-051`)** — Drops tables/columns cleanly, leaves `'seo_manager'` in `staff_role` enum (`ADD VALUE IF NOT EXISTS` in `up()` passed round-trip on PG 18). |
| `008_seo_landings.ts` | `seo_products`, `seo_locations`, `seo_landing_pages`, `seo_landing_faqs`, `seo_landing_links`, `seo_landing_revisions`, `seo_media` | Dynamic `/{product}/{state}/{city}` landing engine, FAQs, internal links, revisions, media metadata. | Yes (verified live `rollback` -> `latest` round-trip on `008_seo_landings`).                                                                                          |

---

## 2. Database Safety Guards & TLS Verification (`db-guard.ts` & `db.ts`)

Verified across **6 dedicated safety test files** (`db-guard.test.ts`, `dev-guard.cli.test.ts`, `readonly-options.test.ts`, `remote-dev-safety.test.ts`, `tls-enforcement.test.ts`, `tls-readiness.test.ts` — **100% passing**):

1. **Test Harness Destructive Guard (`assertSafeTestDatabase` in `apps/backend/src/config/db-guard.ts:74-127`)**:
   - Hard-blocks any non-loopback host (`127.0.0.1`, `localhost`, `::1` only).
   - Rejects AWS RDS (`*.rds.amazonaws.com`), cloud Postgres domains, `DATABASE_SSL=true`, and any DB name not matching `_test` or `_e2e`.
2. **CLI Destructive Guard (`assertSafeDestructiveCli`, `lines 134-169`)**:
   - Blocks `db:rollback` and `db:seed --samples` on remote databases unless explicit `ALLOW_REMOTE_DESTRUCTIVE_DB_OPS=I_HAVE_A_BACKUP` is set, and **unconditionally** blocks when `NODE_ENV=production` or DB name contains `prod`.
3. **Remote Dev Guard (`dev-guard.ts`)**:
   - Blocks `pnpm dev` against remote databases unless `--allow-remote-db` is passed, and supports `--readonly-db` (`-c default_transaction_read_only=on`). _(Caveat: Admin read endpoints crash with `500` under `--readonly-db` due to `audit_log` writes — `DEF-023`.)_
4. **TLS Enforcement (`config/env.ts:82-98`, `config/db.ts:13-37`)**:
   - `NODE_ENV=production` refuses startup if `DATABASE_SSL=false`.
   - When `DATABASE_SSL=true`, `rejectUnauthorized: true` is **strictly hardcoded** (`db.ts:27`) with optional `DATABASE_CA_FILE` PEM bundle verification (`tls-readiness.ts`). Zero `rejectUnauthorized: false` weaknesses exist anywhere in source code.

---

## 3. Schema, Constraint, Index & Encryption Defects

### 3.1 `DEF-005` (P1) — `varchar` Column Width Mismatch vs `@dk/shared` Zod Schemas

| Table & Column              | Migration Definition                 | `@dk/shared` Zod Max           | Runtime Consequence                                          |
| :-------------------------- | :----------------------------------- | :----------------------------- | :----------------------------------------------------------- |
| `callbacks.name`            | `varchar(80)` (`004_requests.ts:25`) | `personNameSchema`: `max(100)` | **`HTTP 500` (`22001`)** on `81–100` char name (reproduced). |
| `partner_applications.name` | `varchar(80)` (`004_requests.ts:40`) | `personNameSchema`: `max(100)` | **`HTTP 500` (`22001`)** on `81–100` char name (reproduced). |
| `grievances.name`           | `varchar(80)` (`004_requests.ts:54`) | `personNameSchema`: `max(100)` | **`HTTP 500` (`22001`)** on `81–100` char name (reproduced). |
| `callbacks.city`            | `varchar(60)` (`004_requests.ts:29`) | `citySchema`: `max(80)`        | **`HTTP 500` (`22001`)** on `61–80` char city (reproduced).  |
| `partner_applications.city` | `varchar(60)` (`004_requests.ts:44`) | `citySchema`: `max(80)`        | **`HTTP 500` (`22001`)** on `61–80` char city (reproduced).  |
| `applications.city`         | `varchar(60)` (`003_leads.ts:83`)    | `citySchema`: `max(80)`        | **`HTTP 500` (`22001`)** on `61–80` char city.               |

### 3.2 `DEF-021` (P2) — Broken Uniqueness Constraints in `008_seo_landings.ts`

1. **Duplicate State Slugs via `NULL` in Composite `UNIQUE`**:
   - `seo_locations` (`008_seo_landings.ts:21`) defines `t.unique(['type', 'parent_id', 'slug'])`. Because `parent_id` is `NULL` for every `type = 'state'` row and PostgreSQL treats `NULL != NULL` inside standard `UNIQUE` indexes (without `NULLS NOT DISTINCT`), posting `{ type: 'state', name: 'Goa', slug: 'goa' }` twice returned **`[201, 201]`**, creating duplicate state records!
2. **Duplicate Published SEO Landing Pages**:
   - `seo_landing_pages` (`008_seo_landings.ts:68`) drops uniqueness on `(product_id, state_id, city_id)` to allow drafts/archives, relying solely on application checks (`assertUniquePublishedCombo`). In `POST /seo/landing-pages/bulk-status` (`seo/landings.ts:551-587`), the pre-loop checks existing `'published'` rows **before** updating any row in the batch, allowing two draft pages for the same product+location to be published simultaneously (**reproduced live: `publishedCountForSameCombo: 2`**). Requires a PostgreSQL partial unique index:
     `CREATE UNIQUE INDEX uq_seo_landing_published ON seo_landing_pages (product_id, COALESCE(state_id, '00000000-...'), COALESCE(city_id, '00000000-...')) WHERE status = 'published';`

### 3.3 `DEF-022` (P2) — Missing `CHECK` Constraints on Financial Bounds & Date Ranges

- `rate_cards` (`001_core.ts:63-91`) has **zero** `CHECK` constraints enforcing `min_rate <= max_rate`, `min_tenure <= max_tenure`, `min_amount <= max_amount`, `min_age <= max_age`, or `effective_to IS NULL OR effective_to >= effective_from`. Reproduced live: `POST /api/v1/admin/rate-cards` with `effectiveFrom: '2026-12-01'` and `effectiveTo: '2026-01-01'` succeeded with **`201`**, creating a permanently dead rate card.

### 3.4 `DEF-039` (P3) — Missing Indexes, `updated_at` Triggers & Foreign Key Cascade Review

- **Foreign Key Integrity**: All 30 FKs use explicit, safe `ON DELETE` rules (`RESTRICT` on financial/customer ledgers `products`, `lenders`, `customers`, `leads`; `SET NULL` on optional `staff_users` attribution; `CASCADE` only on child composition tables `offer_snapshots`, `lead_notes`, `page_content_revisions`, `seo_landing_faqs/links/revisions`). Zero accidental customer-deleting cascades exist.
- **Duplicate Indexes**: **0** duplicate indexes found across all 55 indexes (`unique` vs non-unique combinations inspected).
- **Missing Indexes**:
  1. `grievances(customer_id)` (`004_requests.ts:52` — FK column lacks index; sequential scan when joining customer grievances).
  2. `leads(created_at DESC)` standalone (`003_leads.ts:53` only indexes `(status, created_at)` and `(customer_id, created_at)`, forcing full index/heap scan on unfiltered `GET /admin/leads` and `GET /admin/overview` today-count).
  3. `audit_log(actor_staff_id, created_at)` (`005_admin.ts:31` only indexes `(entity, entity_id)` and `(created_at)`).
- **Stale `updated_at` Columns**: 12 tables declare `updated_at timestamptz NOT NULL DEFAULT now()`, **zero PostgreSQL triggers exist**, and several `UPDATE` paths (e.g., `admin/auth.ts:51,85` updating `staff_users`) do not touch `updated_at`.

### 3.5 Encryption & Hashing Review (`apps/backend/src/lib/crypto.ts`)

- **AES-256-GCM**: Random 12-byte IV (`crypto.randomBytes(12)`) + 16-byte authentication tag per value (`base64(iv || tag || ciphertext)`). Verified across `customers.mobile_enc`, `customers.email_enc`, `customers.pan_enc`, `credit_score_requests`, `callbacks.mobile_enc`, `partner_applications`, and `grievances.mobile_enc`.
- **HMAC-SHA-256 Blind Indexes**: `HASH_PEPPER`-keyed deterministic hashes (`mobile_hash`, `pan_hash`, `ip_hash`, `otpHash`) enable exact equality lookup without exposing plaintext.
- **Argon2id**: Staff passwords hashed via `argon2.argon2id`.
- **Improvement (`DEF-047`, P3)**: Encrypted values lack a key-version prefix (`v1:<base64>`), which will complicate future `DATA_ENCRYPTION_KEY` rotation without downtime.
