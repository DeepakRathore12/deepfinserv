# 08 — Performance QA Report

- **Audit Date**: 2026-12-04
- **Scope**: Production bundle compilation (`@dk/backend` + `@dk/frontend`), asset sizes, local API response latency benchmarks, database query efficiency, memory/CPU hotspots, Next.js SSR/ISR caching, and compression configuration.
- **Methodology Note**: Every metric below explicitly distinguishes **Measured Local Lab Evidence** (executed on Node `v22.23.5` + local PostgreSQL `18` on `127.0.0.1:55432`) from **Static Architectural Estimates**. No live production traffic, CDN hit rates, or load-test throughput numbers are claimed.

---

## 1. Production Build & Bundle Size Measurements (Measured)

### 1.1 Backend Production Build (`pnpm --filter @dk/backend build` — `tsup`, target `node22`)

- **Build Result**: **PASS** in **`86 ms`** (ESM output).
- **Measured Bundle Output (`apps/backend/dist/`)**:
  - `server.js`: **`95.26 KB`**
  - `database/cli.js`: **`18.80 KB`**
  - `database/create-staff.js`: **`1.90 KB`**
  - Shared chunks (`env`, `db`, `migrations`, `seeds`): **`~77.72 KB`**
  - **Assessment**: Extremely lean server bundle with minimal cold-start footprint (`<100 ms`).

### 1.2 Frontend Production Build (`pnpm --filter @dk/frontend build` — Next.js `16.4.6` Turbopack)

- **Build Result**:
  - Offline (API not running): **PASS** (`48/48` static/SSG routes generated).
  - Online (isolated API running on `127.0.0.1:4100`): **PASS** (`51/51` static/SSG routes generated, pre-rendering published `/blog/[slug]` and `/[product]/[[...location]]` pages).
- **Measured `.next/static` Asset Totals**:
  - **Total `.next/static` directory**: **`1,260,948 bytes` (`1.20 MB` uncompressed across all chunks, CSS, and font manifests)**
  - **Largest Uncompressed Client JS Chunks**:
    1. `228.1 KB` — React `19` + Next.js App Router runtime chunk
    2. `164.3 KB` — Shared framework/router chunk
    3. `135.2 KB` — SEO `LandingEditor.tsx` (`1,100+` lines, loaded only on `/seo/landing-pages/*`)
    4. `112.6 KB` — Shared UI/application bundle
  - **Compiled Global CSS**: **`63.1 KB`** uncompressed (`~11–13 KB` gzipped)
  - **Public Static Assets (`apps/frontend/public/`)**: Only crisp vector SVGs (`icon.svg`, brand/UI marks); **zero multi-megabyte raster hero images or bloated icon/animation libraries**.

---

## 2. Local API Latency Benchmarks (Measured on Isolated Local Stack)

Measured warm 5-run average HTTP response times (`fetch` loopback against Express `5.1` + local PostgreSQL `18` seeded with catalogue products, sample lenders/rate cards, published blog, and SEO landing pages):

| Endpoint                   | HTTP Status | 5-Run Warm Average (Local Loopback) | Query Profile                                               |
| :------------------------- | :---------: | :---------------------------------: | :---------------------------------------------------------- |
| `GET /api/v1/health`       |    `200`    |            **`1.99 ms`**            | Single `SELECT 1` pool check.                               |
| `GET /api/v1/seo-landings` |    `200`    |            **`2.06 ms`**            | Indexed `WHERE status = 'published'` + `JOIN seo_products`. |
| `GET /api/v1/page-seo`     |    `200`    |            **`2.63 ms`**            | Full scan of small `page_seo` table (~25 rows).             |
| `GET /api/v1/lenders`      |    `200`    |            **`2.79 ms`**            | `lenders` + correlated `COUNT(rate_cards)` subquery.        |
| `GET /api/v1/blogs`        |    `200`    |            **`2.84 ms`**            | Indexed `(status, published_at)` `LIMIT 20`.                |
| `GET /api/v1/products`     |    `200`    |            **`3.11 ms`**            | `products` + `MIN(rate_cards.min_rate)` aggregate.          |
| `GET /api/v1/page-content` |    `200`    |            **`3.72 ms`**            | Returns all `published` JSONB documents (`page_content`).   |

_(Disclaimer: Local loopback measurements exclude WAN/TLS RTT between EC2 and RDS; in production same-AZ EC2->RDS deployments, add ~`1–3 ms` per SQL round-trip.)_

---

## 3. Performance, Memory, Caching & Core Web Vitals Findings

### 3.1 `DEF-032` (P2) — Synchronous Memory & Event-Loop Blocking in `GET /api/v1/admin/leads.csv`

- **Location**: `apps/backend/src/modules/admin/routes.ts:228-281`
- **Issue**:
  1. Line `229` parses `leadFilterSchema` (including `page`), **ignores `page`**, and executes `.limit(10000)` in a single query.
  2. Lines `263-277` map all `10,000` rows in memory and synchronously execute `decrypt(r.mobile_enc)` (`10,000` AES-256-GCM decipher operations) on the main Node.js thread before `res.send(lines.join('\n'))`.
- **Impact**: Exporting large lead datasets spikes V8 heap allocation and blocks the Express event loop for concurrent customer OTP/application requests. Replace with Knex `.stream()` + chunked HTTP streaming (`res.write`).

### 3.2 `DEF-038` (P3) — Backend Query & Payload Inefficiencies

1. **8 Separate `COUNT(*)` Queries on Admin Dashboard (`admin/routes.ts:74-101`)**: `GET /api/v1/admin/overview` issues 8 separate `COUNT(*)` queries on `leads`, `applications`, `callbacks`, `credit_score_requests`, `grievances`, and `partner_applications`. Combine via `Promise.all` or a single `SELECT (SELECT count(*) ...)` statement, and add a standalone `leads(created_at)` index (`DEF-039`).
2. **Sequential `N+1` Loop in SEO Bulk Generator (`seo/landings.ts:624-662`)**: `POST /api/v1/seo/landing-pages/bulk-generate` iterates up to `500` `(product × location)` pairs sequentially, executing `2–3` SQL round-trips per item (`up to 1,500 sequential queries` inside one HTTP request). Batch-prefetch existing paths and use multi-row `INSERT ... ON CONFLICT DO NOTHING`.
3. **Unfiltered `GET /api/v1/page-content` Map Fetch (`apps/frontend/src/lib/page-content.ts:57-68`)**: Pages like `/calculators/[tool]` fetch the **entire** `published` JSONB document map across all 20+ site routes just to read 4 tab labels.

### 3.3 `DEF-043` (P3) — Image Optimization, CLS Risk & Standalone Server Execution

1. **Zero `next/image` Usage & Missing Dimensions (Estimated CLS Impact)**:
   - `apps/frontend/src/app/(site)/blog/[slug]/page.tsx:74-78` and `apps/frontend/src/app/(site)/[product]/[[...location]]/page.tsx:96-100` render raw `<img>` tags with external/CMS URLs, no `width`/`height` attributes, no `aspect-ratio` reservation, and no AVIF/WebP resizing—causing layout shift (CLS) when hero images load over mobile networks.
2. **Missing `React.cache()` Deduplication Between `generateMetadata` & Page Component**:
   - In Next.js App Router, `getPageContent(path)` and `getPublishedLanding(path)` are called in **both** `generateMetadata()` and the default `Page()` component (`loans/[product]/page.tsx:28,49`; `[product]/[[...location]]/page.tsx:28,52`). Next.js deduplicates identical `fetch` URLs within a render pass, but wrapping `getPageContent` and `getPublishedLanding` in `React.cache()` avoids duplicate JSON parsing and fallback work.
3. **`next start` Warning with `output: 'standalone'`**:
   - `apps/frontend/next.config.ts:19` sets `output: 'standalone'`, while `apps/frontend/package.json:9` (`"start": "next start -p 3000"`) and `infra/pm2/ecosystem.config.cjs:33` invoke `next/dist/bin/next start` (which emitted Next.js's runtime warning during our browser audit: `"next start" does not work with "output: standalone" configuration. Use "node .next/standalone/server.js" instead.`).

### 3.4 Compression & Caching Configuration Review

- **Nginx Compression (`infra/nginx/dkfinance.conf:35-41`)**: `gzip on; gzip_comp_level 5;` enabled for `text/plain`, `text/css`, `application/json`, `application/javascript`, `application/xml`, `image/svg+xml`. _(Express does not add `compression`, which is correct behind Nginx so responses aren't double-compressed.)_
- **Static & ISR Caching**:
  - `/_next/static/` sets `Cache-Control: public, max-age=31536000, immutable` (`dkfinance.conf:70` — fix `add_header` security header inheritance per `DEF-040`).
  - Public App Router pages configure `export const revalidate = 60` (`lib/page-content.ts`, `lib/products.ts`, `lib/seo-landings.ts`), balancing fresh rate-card/CMS edits with low backend load.
  - Public Express GET endpoints (`/products`, `/lenders`, `/blogs`, `/seo-landings`) do not emit `Cache-Control` headers (`DEF-038`); adding `Cache-Control: public, max-age=30, stale-while-revalidate=60` is safe and reduces SSR origin hits.
