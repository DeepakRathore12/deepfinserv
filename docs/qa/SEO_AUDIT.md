# DeepFinServ — SEO Audit Report

**Date:** 2026-12-03  
**Scope:** All public pages, metadata builders (`seo.ts`, `page-seo.ts`, `sitemap.ts`, `robots.ts`), dynamic SEO landing engine (`[product]/[[...location]]/`), JSON-LD structured data, and SEO CMS Portal (`/seo/*`).

---

## 1. Execution Summary

- **Pages Audited (Live Browser + SSR Build):** `/`, `/loans`, `/loans/personal-loan`, `/loans/home-loan`, `/calculators`, `/calculators/emi`, `/calculators/eligibility`, `/credit-score`, `/blog`, `/about`, `/contact`, `/partner`, `/grievance`, `/lending-partners`, `/privacy`, `/terms`, `/apply`, `/robots.txt`, `/sitemap.xml`, and `/nonexistent-page-404-qa`.
- **Result:** Critical SEO defects (double brand suffix on `/blog`, indexable paused `/credit-score`, broken product breadcrumb href on landing pages, ignored `ogTitle`/`ogDescription`, collapsed `nofollow`, missing `JsonLd` on prose pages, missing `icon.svg`) were fixed and re-verified (`PASS`). Production indexing remains controlled by `NEXT_PUBLIC_ALLOW_INDEXING` (**BLOCKED** if `.env.local` setting `false` ships).

---

## 2. Page-Level & Technical SEO Matrix

| Item / Route                                                   | Title & Brand Suffix                                         | Canonical & OG / Twitter                                                  | H1 & Headings                 | JSON-LD / Breadcrumbs                                                               | Robots / Sitemap                                                                                          | Status   |
| -------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------- | ----------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | -------- |
| `/`                                                            | `DeepFinServ — Compare Personal Loans...` (`<title>` unique) | Canonical `/` + OG + Twitter summary_large_image                          | `h1Count: 1`, valid hierarchy | `organizationLd`, `websiteLd`, `faqLd`                                              | Indexable when `NEXT_PUBLIC_ALLOW_INDEXING=true`                                                          | **PASS** |
| `/loans`, `/loans/personal-loan`, `/loans/home-loan`           | Unique titles (`\| DeepFinServ` once)                        | Canonical + OG + Twitter                                                  | `h1Count: 1`                  | `financialProductLd`, `breadcrumbLd`, `faqLd`                                       | Included in `sitemap.xml`                                                                                 | **PASS** |
| `/calculators`, `/calculators/emi`, `/calculators/eligibility` | Unique titles & meta descriptions                            | Canonical + OG + Twitter                                                  | `h1Count: 1`                  | `breadcrumbLd`, `faqLd`                                                             | Included in `sitemap.xml`                                                                                 | **PASS** |
| `/blog` & `/blog/[slug]`                                       | Fixed `"Blog \| DeepFinServ"` (was double suffix)            | Canonical + OG; published posts only                                      | `h1Count: 1`                  | `articleLd`, `breadcrumbLd`                                                         | Published posts included dynamically in `sitemap.xml`                                                     | **PASS** |
| `/about`, `/lending-partners`, `/privacy`, `/terms`            | Unique titles & meta descriptions                            | Canonical + OG                                                            | `h1Count: 1`                  | Added `webPageLd` + `breadcrumbLd` via `ProsePage.tsx`                              | Included in `sitemap.xml` (except `privacy`/`terms` per policy or present as configured)                  | **PASS** |
| `/contact`, `/partner`, `/grievance`                           | Unique titles & meta descriptions                            | Canonical + OG                                                            | `h1Count: 1`                  | `webPageLd` + `breadcrumbLd`                                                        | Public URLs only                                                                                          | **PASS** |
| `/credit-score`                                                | Unique title                                                 | Canonical `/credit-score`                                                 | `h1Count: 1`                  | `breadcrumbLd`                                                                      | Fixed to **`noindex, follow`** & excluded from `sitemap.xml` while paused                                 | **PASS** |
| `/[product]/[[...location]]`                                   | Custom `metaTitle` normalized via `normalizeTitle()`         | `ogTitle`, `ogDescription`, `ogImage` wired; independent `index`/`follow` | `h1Count: 1`                  | Fixed product crumb href to `/loans/${productSlug}`; `faqLd` + `financialProductLd` | Thin-content publish check (`300+` words / unique location copy); published routes added to `sitemap.xml` | **PASS** |
| `/admin/*`, `/seo/*`, `/apply`                                 | Auth/funnel pages                                            | `noindex: true`                                                           | N/A                           | N/A                                                                                 | Disallowed in `robots.ts` & excluded from `sitemap.xml`                                                   | **PASS** |
| `404` (`/nonexistent-page-404-qa`)                             | Clean 404                                                    | `noindex: true`                                                           | `h1Count: 1`                  | No dev string (`"random paths like /hoh"` removed)                                  | HTTP `404`                                                                                                | **PASS** |

---

## 3. Production & Integration Caveats

1. **`NEXT_PUBLIC_ALLOW_INDEXING` Build Guard:** `apps/frontend/.env.local` sets `NEXT_PUBLIC_ALLOW_INDEXING=false`, which forces `noindex, nofollow` globally and `Disallow: /` in `robots.ts`. Production CI/Docker builds MUST set `NEXT_PUBLIC_ALLOW_INDEXING=true` and `NEXT_PUBLIC_SITE_URL=https://deepfinserv.com` (not copying `.env.local`).
2. **Search Console Telemetry:** `SEO_SUMMARY.indexedPages` returns `null` (`"Not connected"`). Google Search Console integration is **BLOCKED** pending domain verification and API/service credentials.
3. **Favicon & Crawl Budget:** Added `apps/frontend/src/app/icon.svg`, eliminating `/favicon.ico` 404 hits into `[product]/[[...location]]`.
