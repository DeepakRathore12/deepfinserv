# DeepFinServ — Responsive & Cross-Viewport Test Report

**Date:** 2026-12-03  
**Viewports Tested:** `320px`, `360px`, `375px`, `390px`, `430px`, `768px`, `1024px`, `1280px`, `1440px`, `1920px` (plus Playwright `Pixel 7` mobile project)  
**Target Build:** `apps/frontend` production build on `http://127.0.0.1:3100`

---

## 1. Viewport Sweep Summary

| Width (px) | Device Class                    | Routes Checked                                                                            | Horizontal Overflow (`scrollWidth > innerWidth`) | Navigation / Tabs / Forms / Tables                                                    | Status   |
| ---------- | ------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------- | -------- |
| `320`      | Small Mobile                    | `/`, `/loans/personal-loan`, `/loans/home-loan`, `/calculators/emi`, `/apply`, `/contact` | **`0px` overflow** (post-fix)                    | `ProductTabs` wraps within `274.36px` (`<= 320px`); `Exit` height `44px`              | **PASS** |
| `360`      | Android Mobile                  | `/`, `/loans/personal-loan`, `/calculators/emi`, `/apply`, `/contact`                     | **`0px` overflow**                               | Cards & hero CTA buttons stack cleanly                                                | **PASS** |
| `375`      | iPhone SE / Mini                | `/`, `/loans/personal-loan`, `/calculators/emi`, `/apply`, `/contact`                     | **`0px` overflow**                               | Forms full-width; calculator sliders/inputs readable                                  | **PASS** |
| `390`      | iPhone 14/15                    | `/`, `/loans/personal-loan`, `/apply`, `/credit-score`                                    | **`0px` overflow**                               | Mobile drawer toggle accessible                                                       | **PASS** |
| `430`      | Large Mobile (`Pixel 7`)        | Full E2E (`e2e/apply.spec.ts`: Personal Loan, Home Loan, Callback, Calculators)           | **`0px` overflow**                               | All touch interactions complete end-to-end                                            | **PASS** |
| `768`      | Tablet Portrait                 | `/`, `/loans/personal-loan`, `/calculators/emi`, `/admin/leads`                           | **`0px` overflow**                               | Multi-column grid scales to 2 cols; tables scroll inside `.overflow-x-auto` container | **PASS** |
| `1024`     | Small Laptop / Tablet Landscape | `/`, `/loans/personal-loan`, `/apply`, `/admin/leads`                                     | **`0px` overflow**                               | Desktop nav visible, zero overlap                                                     | **PASS** |
| `1280`     | Standard Desktop                | Full E2E + all 16 public routes + `/admin/*` + `/seo/*`                                   | **`0px` overflow**                               | Split calculator panel & 2-col hero align cleanly                                     | **PASS** |
| `1440`     | Wide Desktop                    | `/`, `/loans/personal-loan`, `/calculators/emi`, `/apply`                                 | **`0px` overflow**                               | Max-width container centers properly                                                  | **PASS** |
| `1920`     | Full HD Desktop                 | `/`, `/loans/personal-loan`, `/calculators/emi`, `/apply`                                 | **`0px` overflow**                               | No stretched hero/footer backgrounds                                                  | **PASS** |

---

## 2. Responsive Defects Found & Fixed

1. **BUG-016A (`P2`) — `ProductTabs` Clipped Horizontally on `320px–430px` Viewports:**
   - **Before:** Inline-flex pill strip pushed past the right viewport boundary (`right: 368px` on a `320px` screen, `overflowX > 0`).
   - **Fix (`apps/frontend/src/components/ui/Tabs.tsx`):** Added `flex-wrap justify-center` and responsive pill rounding `rounded-[22px] sm:rounded-full`.
   - **Post-Fix Verification (`qa-reg.mjs` at `320×568`):** Max tab `right <= 274.36px`, `scrollWidth === 320` (`overflowX: 0`).
2. **BUG-016B (`P2`) — `/apply` Header `Exit` Touch Target Below 44px Height:**
   - **Before:** Measured `21×16px`.
   - **Fix (`apps/frontend/src/app/apply/layout.tsx`):** Applied `inline-flex min-h-11 items-center px-2` (`37.4×44px` verified). Recommend adding `min-w-11 justify-center` if full `44×44px` square hit area is strictly enforced on icon/short links.
