# Step 1: Company Identity and Contact Information Fix

**Date:** 2026-12-03
**Scope:** Production blocker BUG-009 from `FINAL_RELEASE_READINESS_REPORT.md` (placeholder company identity and contact details in `apps/frontend/src/lib/site.ts`).
**Status:** Code fix complete and verified. The business inputs themselves are still **BLOCKED on the owner** (section 6).

---

## 1. Files inspected

- `apps/frontend/src/lib/site.ts` (full file) and every consumer of `SITE`:
  `SiteHeader.tsx`, `SiteFooter.tsx`, `ContactShell.tsx` (used by `/contact`, `/partner`, `/grievance`), `HomeFaq.tsx`, `StepDone.tsx`, `app/apply/layout.tsx`, `lending-partners/page.tsx`, `privacy/page.tsx`, `lib/seo.ts`, `app/layout.tsx`, `app/robots.ts`, `app/sitemap.ts`, SEO panel pages (`SITE.url` only).
- Project-wide search (both apps, packages, infra, docs, CI) for: `[REDACTED_OFFICER_PLACEHOLDER]`, `[REDACTED_ADDRESS_FRAGMENT]`, `[REDACTED_PHONE_NUMBER]`, `[REDACTED_CONTACT_EMAIL]`, `[REDACTED_GRIEVANCE_EMAIL]`, `10-7`, `[REDACTED_LEGACY_BRAND_NAME]`, `example.com`, `tel:`, `mailto:`, `+91`, 10-digit mobile patterns, hours/office/grievance wording.
- `apps/frontend/.env.example`, `apps/frontend/.env.local` (variable names only, no values read into this report), `infra/docker/frontend.Dockerfile`, `docker-compose*.yml`, `.github/workflows/deploy.yml`, `README.md`.

## 2. Placeholders discovered

| Location                                     | Value                                                             | Problem                                                                                                                         |
| -------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `site.ts` `grievanceOfficer`                 | `[REDACTED_OFFICER_PLACEHOLDER]`                                  | Bracketed placeholder shown publicly (footer, Contact page)                                                                     |
| `site.ts` `address`                          | `[REDACTED_ADDRESS_PLACEHOLDER]`                                  | Bracketed placeholder shown publicly                                                                                            |
| `site.ts` `phoneDisplay` / `phoneHref`       | `[REDACTED_PHONE_NUMBER]`                                         | Unconfirmed number, labelled "Toll free" in UI, used in header, footer, Contact, FAQ, apply pages, lending partners             |
| `site.ts` `whatsappDisplay` / `whatsappHref` | `[REDACTED_WHATSAPP_NUMBER]` / `wa.me/[REDACTED_WHATSAPP_NUMBER]` | Unconfirmed, same number                                                                                                        |
| `site.ts` `email`                            | `[REDACTED_CONTACT_EMAIL]`                                        | Marked `TODO: confirm domain`; also emitted in Organization JSON-LD                                                             |
| `site.ts` `grievanceEmail`                   | `[REDACTED_GRIEVANCE_EMAIL]`                                      | Not confirmed as a real mailbox (not in the original list, found during search); used in footer, Contact, Privacy "your rights" |
| `site.ts` `hours`                            | `Monday to Saturday, 9 am to 7 pm`                                | Unconfirmed business hours (the report listed "10-7"; the code actually held 9 am to 7 pm)                                      |
| `README.md`                                  | Pointed owners at editing `site.ts`                               | Updated                                                                                                                         |

Searched and **not found** anywhere: `[REDACTED_LEGACY_BRAND_NAME]` or other old brand names, GSTIN, CIN, other placeholder phone numbers.

Reviewed and left unchanged (legitimate context):

- Domain `deepfinserv.in` in `infra/`, `docs/deployment*.md`, `.env.example`, `deploy.yml`. It is the intended production domain, but see section 8 (www vs apex mismatch).
- `you@example.com` / `asha@example.com` in form input placeholders and tests.
- `StepDetails.tsx` / `PartnerForm.tsx` input placeholder `98765 43210` (form hint, not a contact detail).
- Backend `seeds/index.ts` text `"Placeholder. Replace with the lender's grievance officer..."`: only on `is_sample` lenders, which the API hides in production.

## 3. Files changed

| File                                                     | Change                                                                                                                        |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `apps/frontend/src/lib/site.ts`                          | Rewritten: env driven, validated config, no hardcoded contact data                                                            |
| `apps/frontend/src/components/layout/SiteHeader.tsx`     | Call links render only when a phone is configured                                                                             |
| `apps/frontend/src/components/layout/SiteFooter.tsx`     | Address, phone, email, grievance officer are conditional; pending fallback; copyright uses legal name if set                  |
| `apps/frontend/src/components/contact/ContactShell.tsx`  | "Reach us directly" card shows only configured items; contact-pending message; escalation steps degrade to the grievance form |
| `apps/frontend/src/components/home/HomeFaq.tsx`          | Phone line conditional; falls back to a callback link                                                                         |
| `apps/frontend/src/components/apply/StepDone.tsx`        | Call and WhatsApp buttons conditional                                                                                         |
| `apps/frontend/src/app/apply/layout.tsx`                 | "Call" help link conditional                                                                                                  |
| `apps/frontend/src/app/(site)/lending-partners/page.tsx` | Empty-list message no longer prints a phone number unless configured                                                          |
| `apps/frontend/src/app/(site)/privacy/page.tsx`          | Data-rights contact falls back to the grievance form                                                                          |
| `apps/frontend/src/lib/seo.ts`                           | Organization JSON-LD adds `email` and `legalName` only when configured                                                        |
| `apps/frontend/src/lib/frontend.test.ts`                 | 3 new tests for the contact parser and defaults                                                                               |
| `apps/frontend/.env.example`                             | Documents the new variables                                                                                                   |
| `README.md`                                              | "Before launch" item 2 updated                                                                                                |
| `docs/qa/STEP_01_COMPANY_IDENTITY_REPORT.md`             | This report                                                                                                                   |

No backend, database, infrastructure, Docker, CI or deployment files were changed.

## 4. Changes implemented

1. **One central config** in `site.ts`: `SITE` now exposes `name`, `url`, `description`, `legalName`, `contactPerson`, `address`, `phone`, `whatsapp`, `email`, `hours`, `grievanceOfficer`, `grievanceEmail`. All consumers read from it. Added `HAS_DIRECT_CONTACT` and an exported pure `parseContact()` for testing.
2. **Safe defaults:** every contact and identity field is `null` unless its env variable holds a valid value. Nothing is hardcoded.
3. **Validation (invalid values are treated as not configured, never shown):**
   - Placeholder detection: bracketed text, `TODO`, `TBD`, `placeholder`, `change me`, `example.com/org/net`.
   - Phone: Indian 10 digit mobile (starts 6 to 9) or `1800` toll-free; `+91`, `91`, `0` prefixes and separators normalised; builds `tel:` links. Label says "Toll free" only for `1800` numbers, otherwise "Phone".
   - WhatsApp: mobile only; builds `wa.me` link.
   - Email: format check, lower-cased. Text fields: whitespace collapsed and length limited.
4. **UI behaviour when unset:** header and apply-page call links disappear; footer shows "Need help? Request a callback"; Contact page shows "Our direct contact details are being finalised. Please use the callback form..."; grievance text points to `/grievance`; Privacy rights text points to the grievance form; FAQ and lending-partners fall back to the callback form. The callback, partner and grievance forms are unaffected.
5. **Branding preserved:** the brand string remains `DeepFinServ`, which is used site-wide, in metadata, and in the Logo. The prompt wrote "DeepFinserv"; I did not change brand casing across the site without your instruction (see section 8).
6. The legal entity name is optional. Nothing assumes the business is incorporated; the footer copyright uses the brand name unless a legal name is configured.

## 5. Environment variables required

All are **build-time** (`NEXT_PUBLIC_*`) and optional. Leave empty until the owner confirms.

| Variable                             | Purpose / format                                                 |
| ------------------------------------ | ---------------------------------------------------------------- |
| `NEXT_PUBLIC_LEGAL_ENTITY_NAME`      | Registered entity name, only if registered                       |
| `NEXT_PUBLIC_CONTACT_PERSON`         | Public contact person (parsed; not currently displayed anywhere) |
| `NEXT_PUBLIC_CONTACT_ADDRESS`        | Public address, max 300 chars                                    |
| `NEXT_PUBLIC_CONTACT_PHONE`          | 10 digit Indian mobile or `1800...` toll-free                    |
| `NEXT_PUBLIC_CONTACT_WHATSAPP`       | 10 digit Indian mobile                                           |
| `NEXT_PUBLIC_CONTACT_EMAIL`          | Customer email                                                   |
| `NEXT_PUBLIC_BUSINESS_HOURS`         | Free text, max 80 chars                                          |
| `NEXT_PUBLIC_GRIEVANCE_OFFICER_NAME` | Named Grievance Officer                                          |
| `NEXT_PUBLIC_GRIEVANCE_EMAIL`        | Monitored grievance mailbox                                      |
| `NEXT_PUBLIC_SITE_URL`               | Already existing (website URL)                                   |

**Deployment wiring not done (outside this step's scope, "do not modify production infrastructure"):** `infra/docker/frontend.Dockerfile` only declares `ARG`s for the older variables, `docker-compose.prod.yml` only passes those, and `.github/workflows/deploy.yml` only sets those. The new variables must be added to those three places (Dockerfile `ARG`, compose `build.args`, workflow `env`) or they will not reach a production build. Until then production will correctly show the pending state.

## 6. Business information still needed from the owner

- Whether DeepFinServ is registered, and the exact legal entity name (and any registration details the owner wants displayed; GSTIN, CIN etc. are not fields yet).
- Confirmed registered/business address.
- Official customer phone (and whether it is toll-free), WhatsApp number, customer email.
- Business hours (the old "9 am to 7 pm" and the "10-7" in the QA note disagree).
- Named Grievance Officer and a monitored grievance mailbox (an RBI requirement for a DSA).
- Confirmation that `deepfinserv.in` mail addresses exist (needed before using them as values).

## 7. Tests executed and actual results

All run on 2026-12-03, Node v20.20.0 (repo requires >=22), after the final edits.

| Check                                                                                                                                                                                                                                           | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm --filter @dk/frontend typecheck`                                                                                                                                                                                                          | PASS, 0 errors                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `pnpm --filter @dk/frontend lint`                                                                                                                                                                                                               | PASS, 0 errors, 0 warnings                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `pnpm --filter @dk/frontend test`                                                                                                                                                                                                               | PASS, 9/9 (6 existing + 3 new: unset/invalid/placeholder values hidden, normalisation of mobile/toll-free/WhatsApp/email/hours, no hardcoded defaults)                                                                                                                                                                                                                                                                                                                  |
| `prettier --check` on changed source files                                                                                                                                                                                                      | PASS                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `pnpm --filter @dk/frontend build` (default, no contact env)                                                                                                                                                                                    | PASS, 48/48 pages                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Browser check on that build (Chrome, headless, standalone server): `/`, `/contact`, `/grievance`, `/partner`, `/privacy`, `/terms`, `/about`, `/lending-partners`, `/loans/personal-loan`, `/apply` at **320, 390 and 1440 px** (30 page loads) | PASS: all HTTP 200; **0 horizontal overflow**; **0 `tel:`, `mailto:` or `wa.me` links**; no `[REDACTED_OFFICER_PLACEHOLDER]`, `[REDACTED_ADDRESS_FRAGMENT]`, `[REDACTED_PHONE_NUMBER]`, `[REDACTED_CONTACT_EMAIL]`, `[REDACTED_GRIEVANCE_EMAIL]`, `TODO`, `undefined`, `null` in text or HTML; 0 empty/`#` links. Header has 0 call links; footer and Contact page show the pending/callback state. Screenshot of `/contact` at 320 px reviewed visually: layout intact |
| Throwaway build with clearly fake test values (`QA Test...`, `hello@qa-test.in`, fake phone)                                                                                                                                                    | PASS: Contact card, footer, header call link, grievance officer line, copyright legal name and Organization JSON-LD (`legalName`, `email`) all rendered from env; no layout overflow. Build artifacts were then rebuilt with default config and checked: no test values remain in the bundle                                                                                                                                                                            |

Not run: Playwright E2E (needs the backend and database; the temporary test database was already removed at the end of the previous QA run). The changed code does not touch the apply, callback or consent logic, but E2E has **not** been re-executed for this step (NOT TESTED). Docker image build: NOT TESTED (daemon offline, unchanged).

## 8. Remaining issues

1. **BLOCKED (owner):** all values in section 6. Until they are supplied the public site shows no phone, WhatsApp, email, address or named Grievance Officer. This is honest, but a DSA likely cannot launch without a named Grievance Officer and a contact route; counsel should confirm what must be displayed.
2. **Deployment wiring** for the new variables (section 5) is not done.
3. `NEXT_PUBLIC_CONTACT_PERSON` is parsed but not displayed anywhere yet; add it to a page only if the owner wants it shown.
4. **Domain inconsistency to resolve:** `apps/frontend/.env.example` uses `https://www.deepfinserv.in`, while `deploy.yml`, nginx and docs use the apex `https://deepfinserv.in`. Pick one canonical host. Not changed here.
5. **Brand casing:** the site uses `DeepFinServ`; your prompt wrote `DeepFinserv`. Confirm the official spelling; it is a single constant in `site.ts` plus hardcoded strings across pages, so changing it is a separate step.
6. Unrelated copy noticed, not changed: `StepDone.tsx` says "Calls you within 2 working hours", a service-level promise that should be confirmed by the business.
7. `/privacy` and `/terms` still carry the legal draft notice (separate blocker).
8. Repository note: `apps/frontend/.env.local` has `NEXT_PUBLIC_ALLOW_INDEXING=false` and no contact variables; keep it out of production builds (unchanged from the earlier report).
