# 07 — UI/UX & Accessibility QA Report

- **Audit Date**: 2026-12-04
- **Scope**: Visual design system, brand consistency, responsive layout (`1440px`, `1280px`, `768px`, `390px`, `320px`), form ergonomics, error clarity, and WCAG 2.1 Level AA accessibility across public customer journeys, `/admin`, and `/seo`.
- **Note**: Per instructions, no UI redesign or source edits were performed during this audit.

---

## 1. Visual Design & Responsive UX Evaluation

### 1.1 Strengths Verified

1. **Clean Visual Hierarchy & Typography**: Consistent Plus Jakarta Sans / Inter font pairing (`globals.css`), clear APR/EMI numerical presentation using tabular spacing, calm surface elevation (`#f3f5fb` / `#ffffff` / `#13162b` navy ink), and generous tap targets (`min-h-11` / `min-h-12` on primary CTAs).
2. **Zero Horizontal Overflow Down to `320px`**: Verified programmatically across 11 representative public routes at `768×1024`, `390×844`, and `320×568` (`responsiveOverflowIssues: []`) plus all 28 routes at `1440×900`. Product tabs (`ProductTabs.tsx`) wrap cleanly at `320px` and update `aria-selected="true"`.
3. **Skip Link Present**: Root `layout.tsx` / `(site)/layout.tsx` includes a keyboard `"Skip to main content"` link targeting `<main id="main">`.

### 1.2 Brand, Copy & UX Defects

| Defect ID     | Severity | Location                                                                                                  | Visual / UX Issue                                                                                                                                                                                   |
| :------------ | :------: | :-------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`DEF-014`** |  **P1**  | `components/ui/FaqList.tsx:25`, `[product]/[[...location]]/page.tsx:129`                                  | Published SEO landing page FAQs display raw `<p>`, `<strong>`, and `<a href="...">` markup as literal text (see screenshot in Report 01).                                                           |
| **`DEF-006`** |  **P1**  | `components/apply/StepOffers.tsx:33-48`                                                                   | Credit Cards wizard tells high-income users `"On your income, lenders usually approve up to about ₹0"` (see screenshot in Report 01).                                                               |
| **`DEF-008`** |  **P1**  | `privacy/page.tsx:31`, `terms/page.tsx:28`                                                                | Prominent yellow warning banner `"Draft for legal review..."` on live legal pages; `"Published on appointment"` placeholders on `/about` & `/grievance`.                                            |
| **`DEF-009`** |  **P1**  | `Hero.tsx:16`, `StepDone.tsx:38`, `PartnerForm.tsx:51`, `CallbackForm.tsx:61`, `credit-score/page.tsx:88` | Misleading UX promises: email confirmations, advisor text messages, and free credit reports that the backend cannot send/generate.                                                                  |
| **`DEF-027`** |  **P2**  | `admin/(panel)/layout.tsx:61-68`, `seo/(panel)/layout.tsx:126-133`                                        | Staff `"Sign out"` disappears completely on mobile (`<768px`) in `/admin`, and `"Log out"` disappears when collapsing the desktop sidebar in `/seo`.                                                |
| **`DEF-025`** |  **P2**  | `(site)/lending-partners/page.tsx:48-51`, `globals.css`                                                   | Publishing CMS body text hides the regulated `<PartnerDirectory />` table; `.prose-dk` class used on 5 pages has zero CSS rules in `globals.css`.                                                   |
| **`DEF-042`** |  **P3**  | `StepDone.tsx:56-60`, `CallbackForm.tsx:99`, `LoanMatcher.tsx:46`                                         | Legacy `"DK"` avatar monogram on application completion screen; conflicting callback SLAs (`"within 2 working hours"` vs `"within 4 business hours"`); hardcoded `10.25%` rate on homepage matcher. |

---

## 2. WCAG 2.1 Level AA Accessibility Audit

### 2.1 Color Contrast Measurements (`DEF-036`, P2)

Computed exact relative luminance contrast ratios against `apps/frontend/src/app/globals.css:7-28`:

| Token Pair                                | Foreground | Background | Measured Ratio  | WCAG AA Minimum (`4.5:1` normal text) |                                                                                          Result                                                                                           |
| :---------------------------------------- | :--------: | :--------: | :-------------: | :-----------------------------------: | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| `--color-ink` on `#ffffff`                | `#13162b`  | `#ffffff`  | **`17.85 : 1`** |               `4.5 : 1`               |                                                                                      **PASS (AAA)**                                                                                       |
| `--color-indigo` on `#ffffff`             | `#2b3695`  | `#ffffff`  | **`10.12 : 1`** |               `4.5 : 1`               |                                                                                      **PASS (AAA)**                                                                                       |
| `--color-muted` on `#ffffff`              | `#6a7090`  | `#ffffff`  | **`4.84 : 1`**  |               `4.5 : 1`               |                                                                                         **PASS**                                                                                          |
| **`--color-muted` on `--color-surface`**  | `#6a7090`  | `#f3f5fb`  | **`4.27 : 1`**  |               `4.5 : 1`               | **FAIL (`DEF-036`)** — Used extensively on hero subtitles, breadcrumbs, `dt` stat labels, and calculator hints (`12px–15px`). Darken `--color-muted` to `#5c6282` (`5.1:1` on `#f3f5fb`). |
| **`--color-warn` on `--color-warn-soft`** | `#b26b00`  | `#fff3dc`  | **`4.07 : 1`**  |               `4.5 : 1`               |                                  **FAIL (`DEF-036`)** — Used on warning pills/draft banners (`12px–14px`). Darken `--color-warn` to `#945700` (`5.2:1`).                                  |

### 2.2 Keyboard Navigation, Semantics & Screen Reader Findings (`DEF-035` & `DEF-036`, P2)

1. **Interactive `<Link>` Nested Inside `<label>` (`StepVerify.tsx:95-104` — WCAG 4.1.2 / HTML5)**:
   - The OTP consent `<label>` wraps both `<input type="checkbox">` and `<Link href="/privacy">Privacy Policy</Link>`. Clicking or activating the link toggles/conflicts with the checkbox across assistive technologies. Move the `<label>` text or place the link adjacent via `aria-describedby`.
2. **Mobile Navigation Drawers Lack Modal Focus Management (`SiteHeader.tsx:84-138`, `seo/(panel)/layout.tsx:73-142` — WCAG 2.1.2 / 2.4.3)**:
   - Neither drawer traps `Tab`/`Shift+Tab` focus, binds `Escape` to close, restores focus to the trigger button on close, or declares `role="dialog" aria-modal="true"`. Keyboard users tab behind the open overlay into invisible page links.
3. **Custom `role="radiogroup"` Missing Arrow-Key & Roving `tabIndex` (`LoanMatcher.tsx:51-71`, `StepOffers.tsx:54-95` — WAI-ARIA Radio Group Pattern)**:
   - Both components render `<div role="radiogroup">` with `<button role="radio" aria-checked={...}>` items, which puts every radio option in the `Tab` sequence without `ArrowUp`/`ArrowDown`/`ArrowLeft`/`ArrowRight` selection.
4. **Form Hint/Error Association & Missing `aria-invalid` (`components/ui/Field.tsx:13-27`, `StepDetails.tsx:154` — WCAG 3.3.1 / 3.3.2)**:
   - `Field.tsx` wraps label text, `<input>`, hint `<span>`, and error `<span>` all inside a single `<label>` element without `id` / `aria-describedby`, causing screen readers to announce the entire concatenated paragraph on every keystroke/focus.
   - The bureau consent checkbox in `StepDetails.tsx:154` omits `aria-invalid={Boolean(err.bureauConsent)}`.
5. **Unlabelled Table Controls & Empty Headers in Portals (`seo/(panel)/pages/page.tsx:237`, `seo/(panel)/landing-pages/page.tsx`, `admin/(panel)/lenders/page.tsx`)**:
   - `"Noindex"` checkboxes and bulk-selection checkboxes inside table cells have no `aria-label` (e.g., `aria-label={`Noindex ${row.path}`}`), and action columns render empty `<th></th>` headers without `<span className="sr-only">Actions</span>`.
6. **Non-Decorative Blog Cover Image Uses Empty `alt=""` (`blog/[slug]/page.tsx:74-78` — WCAG 1.1.1, `DEF-043`)**:
   - Featured blog hero images render `alt=""`, hiding editorial imagery from screen readers instead of falling back to `post.title`.
