# API

Base path `/api/v1`. JSON in and out, 100 KB body limit. Every error has the same shape:

```json
{
  "error": {
    "code": "validation_failed",
    "message": "Please check the highlighted fields",
    "fields": { "mobile": "Enter a valid 10-digit mobile number" }
  }
}
```

Request bodies are validated with the schemas in `packages/shared/src/api.ts`.

## Public

| Method and path                               | Auth              | Body or query                                                     | Response                                                                                                                                                     |
| --------------------------------------------- | ----------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GET `/health`                                 |                   |                                                                   | `{status:'ok'}` or 503                                                                                                                                       |
| GET `/products`                               |                   |                                                                   | `{data:[{slug, aprFrom}]}` from live rate cards                                                                                                              |
| GET `/lenders`                                |                   |                                                                   | `{data:[{id, name, lenderType, regulator, website, grievanceContact, logoPath, showOnHome, displayOrder}]}`; `logoPath` is relative to the API base, or null |
| GET `/lenders/:id/logo?v=`                    |                   |                                                                   | The logo image, cached for a year (the `v` changes on each upload)                                                                                           |
| POST `/otp/send`                              |                   | `{mobile, purpose: apply\|score\|callback}`                       | 201 `{challengeId, resendAfter}`                                                                                                                             |
| POST `/otp/verify`                            |                   | `{challengeId, code}`                                             | `{verificationToken}` (15 minutes, single use)                                                                                                               |
| POST `/leads`                                 |                   | loan request + `verificationToken`, `consentContact:true`, `utm?` | 201 `{leadId, leadToken}` (2 hours)                                                                                                                          |
| GET `/leads/:id/offers?sort=apr\|emi\|amount` | Bearer lead token |                                                                   | `{offers:[…], maxEligible, ruleVersion}`                                                                                                                     |
| POST `/applications`                          | Bearer lead token | details + `offerId`, `consentBureau:true`                         | 201 `{referenceNo}`; repeat calls return the same reference                                                                                                  |
| POST `/credit-score/requests`                 |                   | `{fullName, pan, verificationToken, consentBureau:true}`          | 201 `{status:'advisor_review', reference}`                                                                                                                   |
| POST `/callbacks`                             |                   | `{name, mobile, product\|null, city, slot}`                       | 201 `{id}`                                                                                                                                                   |
| POST `/partners`                              |                   | `{name, mobile, email, city, profession, experience}`             | 201 `{id}`                                                                                                                                                   |
| POST `/grievances`                            |                   | `{name, mobile, referenceNo?, category, message}`                 | 201 `{ticketNo}`                                                                                                                                             |
| GET `/blogs?page=`                            |                   |                                                                   | Published posts only `{data, page, total}`                                                                                                                   |
| GET `/blogs/:slug`                            |                   |                                                                   | One published post including Markdown `body`                                                                                                                 |
| GET `/page-seo`                               |                   |                                                                   | Map of path → `{metaTitle, metaDescription, ogTitle, ogDescription, noindex, updatedAt}`                                                                     |
| GET `/page-content`                           |                   |                                                                   | Map of path → `{document, publishedAt, updatedAt}` (**published** page documents only; cache ~60s)                                                           |
| GET `/seo-landings`                           |                   |                                                                   | Published indexable landing paths for sitemap                                                                                                                |
| GET `/seo-landings/by-path?path=`             |                   |                                                                   | One published landing (HTML fields, FAQs, links) or 404                                                                                                      |

OTP: 6 digits, valid 5 minutes, 5 wrong tries, 30 seconds between sends, 5 sends per number per hour.

## Staff (`/admin`, session cookie)

| Method and path                                            | Role             | Notes                                                                                      |
| ---------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------ |
| POST `/admin/auth/login`                                   |                  | `{email, password}`. Locks for 15 minutes after 5 failures                                 |
| POST `/admin/auth/logout`, GET `/admin/auth/me`            | any              |                                                                                            |
| GET `/admin/summary`                                       | any              | Counts for the overview                                                                    |
| GET `/admin/leads?status&product&page`                     | any              | Mobile masked                                                                              |
| GET `/admin/leads/:id`                                     | any              | Decrypted record; the view is audited                                                      |
| PATCH `/admin/leads/:id`                                   | any              | `{status?, note?, assignToMe?}`                                                            |
| GET `/admin/leads.csv`                                     | admin            | No PAN, DOB or full mobile; formulas neutralised; audited                                  |
| GET `/admin/queues/:queue`                                 | any              | `callbacks`, `credit-score`, `grievances`, `partners`; audited                             |
| PATCH `/admin/queues/:queue/:id`                           | any              | `{status, resolution?}`                                                                    |
| GET, POST `/admin/lenders`; PUT `/admin/lenders/:id`       | admin for writes | Body includes `showOnHome` and `displayOrder`                                              |
| PUT, DELETE `/admin/lenders/:id/logo`                      | admin            | Raw PNG, JPEG or WebP body up to 200 KB, type checked from the bytes; SVG refused; audited |
| GET, POST `/admin/rate-cards`; PUT `/admin/rate-cards/:id` | admin for writes |                                                                                            |

## SEO portal (`/seo`, session cookie)

Role must be `seo_manager` or `admin`. Agents get 403. Sign-in still uses `POST /admin/auth/login`.

| Method and path                    | Notes                                                                                           |
| ---------------------------------- | ----------------------------------------------------------------------------------------------- |
| GET `/seo/summary`                 | Published/draft blog counts and page SEO row count                                              |
| GET `/seo/blogs?status=`           | Staff list (`draft` \| `published` \| `all`)                                                    |
| GET `/seo/blogs/:id`               | Full post including draft body                                                                  |
| POST `/seo/blogs`                  | Create; body `{slug, title, excerpt, body, coverUrl?, metaTitle?, metaDescription?, status?}`   |
| PUT `/seo/blogs/:id`               | Update / publish / unpublish                                                                    |
| DELETE `/seo/blogs/:id`            | Permanent delete                                                                                |
| GET `/seo/pages`                   | Page list with `h1`, SEO titles, `dirty` (draft ≠ published)                                    |
| GET `/seo/pages/document?path=`    | Full draft + published document for one allowlisted path                                        |
| PUT `/seo/pages/document`          | Save draft only: `{path, document}` (Zod `pageDocumentSchema`); does not change public site     |
| POST `/seo/pages/publish`          | `{path}` copies draft → published, sets `published_at`, syncs `page_seo`, audits `publish_page` |
| POST `/seo/pages/revert`           | `{path}` resets draft to published                                                              |
| PUT `/seo/pages`                   | Legacy meta-only upsert into draft.seo + sync `page_seo`                                        |
| GET/POST `/seo/products`           | SEO landing products; PUT/DELETE `/seo/products/:id`                                            |
| GET `/seo/locations/states`        | States; GET `/seo/locations/cities/:stateId`; POST/PUT `/seo/locations`                         |
| GET `/seo/landings`                | Filtered/paginated landing list                                                                 |
| POST `/seo/landings`               | Create (HTML sanitized); embed faqs + internalLinks                                             |
| GET/PUT/DELETE `/seo/landings/:id` | Read / update / delete                                                                          |
| PATCH `/seo/landings/:id/status`   | `{status: draft\|published\|archived}`; publish gates uniqueness + thin-content                 |
| POST `/seo/landings/:id/duplicate` | Clone as draft                                                                                  |
| POST `/seo/landings/bulk`          | `{ids, action: publish\|unpublish\|archive\|delete}`                                            |

`document` shape: `{ seo: { metaTitle, metaDescription, ogTitle, ogDescription, ogImage, noindex }, onPage: { h1, intro }, faqs?: {q,a}[], sections?: Record<string,string> }`. Unknown paths return 404. FAQ text is editable; there is no FAQPage JSON-LD.

Landing public URLs: `/{product}` / `/{product}/{state}` / `/{product}/{state}/{city}`. Catalogue pages stay under `/loans/{product}`.

Writes from another origin are rejected.

## Rate limits

API: 120 requests a minute per IP. Forms: 10 per 15 minutes. OTP: 6 per 15 minutes. Staff login: 10 per
15 minutes. Nginx adds an edge limit in front of these.
