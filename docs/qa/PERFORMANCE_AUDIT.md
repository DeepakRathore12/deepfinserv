# DeepFinServ — Performance Audit Report

**Date:** 2026-12-03  
**Environment:** Local Next.js 16 production server (`next start` on `127.0.0.1:3100`) + local Express backend (`:4100`) + PostgreSQL 18 (`:55432`) via headless Chromium (`qa-perf-a11y-rl.mjs`) and `next build` output analysis.

---

## 1. Execution Summary

- **Frontend Bundle & Build:** Built all 48 App Router routes with zero type/lint errors; largest public client JS route footprint ~`1,108 KB` decoded chunks transferred across `/` (`calc`/`chart` split into client islands; blog/prose pages remain lightweight SSR).
- **Live Local Web Vitals & API Timing:** Verified via Chrome `PerformanceNavigationTiming` + `PerformanceObserver` (`FCP`, `LCP`, `CLS`) and sequential `fetch` latency measurements after final fixes.

---

## 2. Measured Metrics

### 2.1 Web Vitals (Local Production Build, Headless Chrome)

| Route                  | TTFB    | FCP      | LCP      | CLS      | Requests | Decoded JS Size | Status                                       |
| ---------------------- | ------- | -------- | -------- | -------- | -------- | --------------- | -------------------------------------------- |
| `/`                    | `8 ms`  | `352 ms` | `352 ms` | `0.0000` | `20`     | `1,108 KB`      | **PASS** (Local)                             |
| `/loans/personal-loan` | `13 ms` | `100 ms` | `100 ms` | `0.0000` | —        | —               | **PASS** (Local)                             |
| `/calculators/emi`     | `5 ms`  | `72 ms`  | `72 ms`  | `0.0000` | —        | —               | **PASS** (Local)                             |
| `/apply`               | `5 ms`  | `36 ms`  | `36 ms`  | `0.0632` | —        | —               | **PASS** (Local, `< 0.1` good CLS threshold) |

### 2.2 Backend API Latency (Cold -> Warm Local PostgreSQL 18)

| Endpoint               | Avg Response Time | Status   |
| ---------------------- | ----------------- | -------- |
| `GET /api/v1/health`   | `5.5 ms`          | **PASS** |
| `GET /api/v1/lenders`  | `6.1 ms`          | **PASS** |
| `GET /api/v1/blogs`    | `8.5 ms`          | **PASS** |
| `GET /api/v1/page-seo` | `8.0 ms`          | **PASS** |
| `GET /api/v1/products` | `8.1 ms`          | **PASS** |

---

## 3. Observations, Bottlenecks Found & Recommendations

1. **Fixed Bottleneck — `/favicon.ico` Catch-All Hit:** Before adding `apps/frontend/src/app/icon.svg`, every page load triggered `/favicon.ico` -> matched `[product]/[[...location]]/` catch-all SSR -> emitted backend lookup + 404. Fixed cleanly (`0` failed requests now).
2. **INP & External Lighthouse Score:** Lighthouse full throttled mobile audit over staging/production CDN was **NOT TESTED** because production AWS EC2/RDS + CDN endpoints do not exist locally; local loopback TTFB (`7–16 ms`) represents server compute without WAN latency. Run Lighthouse CI against staging/production behind Nginx + SSL with gzip/brotli enabled before launch.
3. **Database Indexing at Scale:** Add composite `(status, created_at DESC)` index on `leads` and `(entity, entity_id, created_at DESC)` on `audit_log` before high-volume marketing traffic.
4. **Lender Logo Caching:** `GET /lenders/:id/logo` already sets `Cache-Control: public, max-age=604800, immutable` (`etag` + `CORP: cross-origin`), keeping repeat asset overhead minimal.
