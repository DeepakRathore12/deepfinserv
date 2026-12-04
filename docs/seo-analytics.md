# SEO and analytics

## What is in place

- Metadata API on every page: unique title and description, canonical URL, Open Graph.
- JSON-LD: `FinancialService` organisation and `WebSite` on every page, `WebPage` and `BreadcrumbList` per page,
  `Service` on product pages. No `FAQPage` markup: Google limits FAQ rich results to authoritative government
  and health sites, so it adds nothing here.
- `sitemap.xml` lists the 22 indexable URLs. `robots.txt` blocks `/apply`, `/admin` and `/api/`.
- Set `NEXT_PUBLIC_ALLOW_INDEXING=false` on staging builds: pages get `noindex` and `robots.txt` blocks
  everything. Production builds leave it unset or `true`.
- Pages are static or revalidated server components with system-ui fallbacks and `next/font`, so they are
  fast on mid-range Android phones over 4G, which is most of this audience.

## Analytics

Google Tag Manager loads only after the visitor accepts the cookie banner. Set `NEXT_PUBLIC_GTM_ID`, and
configure GA4 inside GTM. The site pushes these events to `dataLayer`:

`loan_matcher_start`, `otp_sent`, `otp_verified`, `lead_created`, `offers_viewed`, `offer_selected`,
`application_submitted`, `score_requested`, `callback_requested`, `partner_applied`, `grievance_submitted`.

No personal data goes into events. Mark `lead_created` and `application_submitted` as conversions in GA4.

Search Console: set `NEXT_PUBLIC_GSC_VERIFICATION` and submit `/sitemap.xml`.

## SEO manager portal

Staff with role `seo_manager` sign in at `/seo/login` (same session cookie as `/admin`). They can:

- Draft and publish Markdown blog posts at `/blog` and `/blog/{slug}` (title, excerpt, body, meta title/description). Blog editor includes a short SEO checklist (title, meta, H1 = title, publish date).
- Edit structured page content at `/seo/pages` for every marketing path (home, loans, products, calculators, contact shells, about/privacy/terms, blog index). Tabs: **SEO** | **On-page** | **FAQs** | **Sections/Body**. Soft character counters for title (~30–60) and meta description (~120–160); not hard blocks.
- Soft publish: edits save to `page_documents.draft`; **Publish** copies to `published` and syncs `page_seo`. The public site always reads published only via `GET /page-content`, with code defaults if a field is empty or the API is down.
- Manage **product × location landing pages** at `/seo/landings` (create/edit, FAQs, SERP preview, publish). Public URLs: `/{product}/{state?}/{city?}`. Location pages require unique main copy before publish (doorway guard). FAQ text is on-page only — no FAQPage JSON-LD.
- Manage SEO products and locations; view sitemap URLs and analytics placeholders (GSC/GA4 not fabricated).
- Admins can use the same portal. Agents cannot.

Editable fields (per path): `seo.*`, `onPage.h1` / `intro`, optional `faqs[]`, and page-type `sections` (hero stats, process copy, calculator tab label, prose Markdown `body`, product short/card lines).

Create a user: `pnpm --filter @dk/backend staff:create seo@example.com "SEO Manager" seo_manager`.

`robots.txt` disallows `/seo` and `/admin`. Published blogs are included in `sitemap.xml`. Publish bumps `updated_at` so sitemap `lastModified` moves with content.

## Content work that moves rankings

Use the blog for product guides and comparison explainers. Next steps still worth doing: city pages for cities
DeepFinServ actually serves (with the local office address, not doorway pages), and lender-specific comparison
pages once rate cards are real.
