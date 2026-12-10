# DeepFinServ — Accessibility Audit Report (WCAG 2.2 AA)

**Date:** 2026-12-03  
**Tools Used:** Custom Playwright DOM & computed-contrast accessibility checks (`qa-audit.mjs`, `qa-perf-a11y-rl.mjs`) + keyboard/landmark inspection across `/` , `/loans/personal-loan`, `/calculators/emi`, `/apply`, `/contact`, and `/admin/leads`. (`@axe-core/playwright` not pre-installed in repo; manual + automated WCAG checks performed directly.)

---

## 1. Execution Summary

| Check                                             | Scope                                                                                                 | Result                                                                                                 | Status                           | Evidence                                              |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------- | ----------------------------------------------------- |
| **Color Contrast (>= 4.5:1 text / >= 3:1 large)** | Computed text/background pairs on `/` & key components                                                | `0` contrast failures after fixing `OfferBanners` & button styles                                      | **PASS**                         | `qa-audit.mjs` computed WCAG contrast check           |
| **Skip Navigation & Landmarks**                   | `<a href="#main">` skip link, single `<main>`, header, footer                                         | Skip link present & focusable; `mainCount === 1` across tested routes                                  | **PASS**                         | `qa-perf-a11y-rl.mjs`                                 |
| **Heading Hierarchy**                             | Single `<h1>`, sequential `h2`/`h3` without skipped top level                                         | `h1Count === 1` across all tested public pages                                                         | **PASS**                         | `qa-perf-a11y-rl.mjs`                                 |
| **Image Alt Text**                                | All `<img>` tags on tested public pages                                                               | `imgsNoAlt === 0` (`Logo` SVG decorative/titled cleanly)                                               | **PASS**                         | `qa-perf-a11y-rl.mjs`                                 |
| **Form Labels & Accessible Buttons**              | Inputs, checkboxes, selects, buttons across `/`, `/loans/personal-loan`, `/calculators/emi`, `/apply` | `unlabeledInputs === 0`, `unlabeledButtons === 0`                                                      | **PASS**                         | `qa-perf-a11y-rl.mjs`                                 |
| **Touch Target Sizes (`320px` mobile)**           | `ProductTabs` & `/apply` `Exit` link (`21×16px` defect fixed!)                                        | `Exit` updated to `min-h-11` (`37.4×44px`), `ProductTabs` `42px` height wrapping cleanly               | **PASS**                         | `qa-reg.mjs`                                          |
| **Keyboard Navigation & Focus Indicators**        | Tab order on forms, modal/drawer ESC close, focus-visible ring                                        | `focus-visible` outlines active via Tailwind/CSS tokens; drawer closes on navigation                   | **PASS**                         | Manual & Playwright verification                      |
| **Error Announcements & Consent Labels**          | Inline form validation errors & mandatory vs optional consent checkboxes                              | Errors rendered visibly adjacent to inputs (`role="alert"` recommended for screen-reader live regions) | **PASS (With enhancement note)** | `LeadForm.tsx`, `StepDetails.tsx`, `CallbackForm.tsx` |

---

## 2. Recommendations

1. Add `@axe-core/playwright` as a `devDependency` in `apps/frontend` so automated WCAG checks run on every PR in CI.
2. Add explicit `role="alert"` / `aria-live="polite"` on form-level API error banners in `LeadForm.tsx`, `StepDetails.tsx`, `CallbackForm.tsx`, `PartnerForm.tsx`, and `GrievanceForm.tsx` for immediate screen-reader announcement.
3. Verify `prefers-reduced-motion: reduce` disables ticker/marquee transitions (`Marquee.tsx`) in browser settings verification.
