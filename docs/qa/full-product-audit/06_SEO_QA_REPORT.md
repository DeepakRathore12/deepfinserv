# 06 — SEO & Digital Marketing QA Report

- **Audit Date**: 2026-12-04
- **Required Canonical Domain**: **`https://www.deepfinserv.in`**
- **Scope**: Technical SEO inspection across all 28 public routes (`(site)` + `/apply`), `robots.txt`, `sitemap.xml`, JSON-LD structured data, Open Graph / Twitter cards, canonicalization,Nginx/CI domain configuration, staging indexability protection, and GTM privacy.
- **Note on Live Search Indexing**: Live Google Search Console indexing and live DNS/TLS redirect checks were **not claimed or fabricated** (`GSC` shows `"Not connected"` in `/seo`, and live infrastructure probing is out of scope per audit rules — marked `BLOCKED`). All HTML/HTTP findings below were measured directly from a production `next build` served with `NEXT_PUBLIC_SITE_URL=https://www.deepfinserv.in`.

---

## 1. Critical & High SEO Blockers

### 1.1 `DEF-007` (P1) — Canonical Domain Inversion (`deepfinserv.in` vs `www.deepfinserv.in`)

The canonical domain requirement is **`https://www.deepfinserv.in`**, but repository configurations contradict each other and actively force apex (`non-www`) in production:

| File & Line                                     | Configured Domain / Redirect                                                    | Matches `https://www.deepfinserv.in`? |
| :---------------------------------------------- | :------------------------------------------------------------------------------ | :-----------------------------------: |
| `apps/frontend/src/lib/site.ts:11`              | Fallback default `'https://deepfinserv.in'`                                     |                **NO**                 |
| `apps/frontend/.env.example:2`                  | `NEXT_PUBLIC_SITE_URL=https://www.deepfinserv.in`                               |                **YES**                |
| `.env.example:10,14` (root Docker)              | `CORS_ORIGINS=https://deepfinserv.in` / `SITE_URL=https://deepfinserv.in`       |                **NO**                 |
| `.github/workflows/deploy.yml:24`               | `NEXT_PUBLIC_SITE_URL: https://deepfinserv.in` (baked at `pnpm build`!)         |                **NO**                 |
| `infra/nginx/dkfinance.conf:15,20-26`           | **`return 301 https://deepfinserv.in$request_uri;`** from `www.deepfinserv.in`! |         **NO (INVERTED 301)**         |
| `infra/nginx/prod-https.conf.template:17,20-28` | **`return 301 https://${APEX_DOMAIN}$request_uri;`** from `www.${APEX_DOMAIN}`! |         **NO (INVERTED 301)**         |

- **Impact**: If deployed as-is, Nginx will `301`-redirect every `https://www.deepfinserv.in/*` visitor and Googlebot crawl to `https://deepfinserv.in/*`, while `.github/workflows/deploy.yml` bakes `https://deepfinserv.in` into `<link rel="canonical">`, `sitemap.xml`, `robots.txt`, and JSON-LD `@id` URLs.

### 1.2 `DEF-008` (P1) — Production CI Enables Indexing (`NEXT_PUBLIC_ALLOW_INDEXING: 'true'`) While Legal Pages Are Drafts

- **Staging / Dev Protection**: `apps/frontend/src/lib/site.ts:34`, `layout.tsx:24`, and `robots.ts:8-11` default `allowIndexing` to `false` unless `NEXT_PUBLIC_ALLOW_INDEXING === 'true'`, emitting `<meta name="robots" content="noindex, nofollow">` globally and `Disallow: /` in `/robots.txt`. Root `.env.example:15` and `docker-compose.prod.yml:59` safely default `ALLOW_INDEXING:-false`.
- **Risk**: `.github/workflows/deploy.yml:25` hardcodes `NEXT_PUBLIC_ALLOW_INDEXING: 'true'`, which would immediately expose draft legal banners (`/privacy`, `/terms`) and placeholder corporate/Grievance Officer strings (`"Published on appointment"`) to Google indexing.

---

## 2. Public Route Metadata, Heading & Structured Data Audit (28 Routes Measured Live)

### 2.1 Verified Strengths

- **Unique `<title>` & `<link rel="canonical">`**: All 27 valid public routes (excluding `/apply` `noindex` check and `404` checks) rendered unique `<title>` tags and exact `<link rel="canonical" href="https://www.deepfinserv.in/...">` when built with `NEXT_PUBLIC_SITE_URL=https://www.deepfinserv.in`.
- **`robots.txt` Directives**: Properly emits `Disallow: /admin`, `Disallow: /seo`, `Disallow: /api` and `Sitemap: https://www.deepfinserv.in/sitemap.xml` when `NEXT_PUBLIC_ALLOW_INDEXING=true`; `/apply`, `/admin/*`, and `/seo/*` emit `noindex`.
- **JSON-LD Validity**: 100% of emitted `<script type="application/ld+json">` blocks (`Organization`, `WebSite`, `FinancialProduct`/`Service`, `WebPage`, `BlogPosting`, `BreadcrumbList`, `FAQPage` on `FaqSection`) parsed as valid JSON in Playwright (`jsonLds: ['valid', ...]`).

### 2.2 Measured Metadata, Social Card & Sitemap Defects

1. **Missing `og:image` & `twitter:image` Across All 28 Public Routes (`DEF-028`, P2)**:
   - Live browser inspection recorded `missingOgImageCount: 28` and `missingTwitterImageCount: 28`.
   - **Three Compounding Bugs**:
     1. `/seo/pages/document` lets SEO managers edit `seo.ogImage`, but `page_seo` (`006_seo_cms.ts`) has no `og_image` column, `syncPageSeo()` (`seo/routes.ts:44-62`) discards it, `GET /api/v1/page-seo` never returns it, and `resolvePageMetadata()` (`lib/page-seo.ts:34-47`) never passes `ogImage` to `pageMetadata()`.
     2. `apps/frontend/src/app/(site)/blog/[slug]/page.tsx:43-50` calls `pageMetadata()` without passing `ogImage: post.ogImage || post.coverUrl || undefined`.
     3. `apps/frontend/src/lib/seo.ts:42-46` omits `images` from the `twitter` metadata object and defines no site-wide fallback OG image (`public/og-default.png`).
2. **Sitemap Defects (`DEF-029`, P2 & `DEF-049`, P3)**:
   - `apps/frontend/src/app/sitemap.ts:16-42` never fetches `getPageSeoMap()` or `getPageContentMap()`, so static pages marked **`noindex = true`** in the SEO portal remain listed in `/sitemap.xml` (sending conflicting signals to Googlebot).
   - Static URLs stamp `lastModified: new Date()` on every render instead of actual content timestamps, `sitemap.ts` declares no `export const revalidate = 300`, `/credit-score` is omitted from `STATIC_PATHS`, and `listPublishedBlogs(20)` truncates blog URLs at 20.
   - Building `next build` while the backend API is down silently generates `48` static routes instead of `51` (dropping SSG blog & landing pre-renders).
3. **Title & Description Length Outliers + Duplicate Suffixes (`DEF-041`, P3)**:
   - **5 product `<title>` tags exceed 60 characters** once layout template `%s | DeepFinServ` (`+14` chars) is appended:
     - `/loans/credit-cards`: `70` chars (`Compare Credit Cards: Cashback, Travel and Lifetime Free | DeepFinServ`)
     - `/loans/home-loan`: `69` chars
     - `/loans/personal-loan`: `67` chars
     - `/loans/business-loan`: `63` chars
     - `/loans/loan-against-property`: `62` chars
   - **16 public routes have meta descriptions under 120 characters** (e.g., `/apply` `47` chars, `/terms` `68` chars, `/blog` `71` chars, `/calculators/balance-transfer` `84` chars).
   - **Double Brand Suffix on Portals**: `/admin/login` renders `<title>Staff | DeepFinServ | DeepFinServ</title>` and `/seo/login` renders `<title>SEO | DeepFinServ | DeepFinServ</title>` because child layouts hardcode `| DeepFinServ` inside root layout `%s | DeepFinServ`.
   - **Duplicate `<h1>` in Markdown Blogs**: `markdownToHtml()` (`lib/markdown.ts:54`) converts `# Heading` to `<h1>`, producing `h1Count: 2` on `/blog/personal-loan-checklist-2026` alongside the article title `<h1>`.
   - **Typeless JSON-LD Passthrough**: `scrubSchemaJson()` (`sanitize-html.ts:102-106`) injects `"@context": "https://schema.org"` even when `"@type"` is absent, emitting an invalid schema object onto SEO landing pages.
4. **Broken Internal Links on SEO Landing Pages (`DEF-024`, P2)**:
   - Custom SEO products render `<Link href="/loans/gold-loan">` (`ERR_TOO_MANY_REDIRECTS` on RSC prefetch + `404` on click) and unpublished parent state breadcrumbs (`/${product}/${state}` -> `404`).

---

## 3. Analytics & Advertising Privacy Verification

- **Google Tag Manager (`Analytics.tsx` + `CookieNotice.tsx` + `lib/analytics.ts`)**:
  - GTM `<Script>` only injects when `NEXT_PUBLIC_GTM_ID` is configured **and** `hasAnalyticsConsent()` is `true` (`dk_consent_analytics === 'granted'`).
  - **Zero PII Leakage**: Verified across all 7 client event emitters that no customer name, phone, email, PAN, DOB, salary, or application reference number is ever passed to `track()` or URL query parameters.
  - **Pre-Consent Queueing Defect (`DEF-030`, P2)**: `track()` (`lib/analytics.ts:25-29`) pushes events to `window.dataLayer` unconditionally even before consent is granted; if the user clicks `"Accept"` later in the same session, GTM flushes the pre-consent history. Guard `track()` with `if (!hasAnalyticsConsent()) return;`.
