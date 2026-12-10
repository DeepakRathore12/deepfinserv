# 12 — Production Readiness Checklist

- **Audit Date**: 2026-12-04
- **Target Canonical Domain**: `https://www.deepfinserv.in`
- **Current Release Gate Decision**: **`NO-GO` FOR PRODUCTION** | **`NO-GO` FOR STAGING** _(until Phase 0/1 blockers below are completed)_

---

## 1. Mandatory Go / No-Go Gate Checklist

|    #     | Readiness Gate                                                      |           Status           | Blocking Defects / Evidence                                                                                                                                                                                                                                                                             |                  Owner Approval Required?                  |
| :------: | :------------------------------------------------------------------ | :------------------------: | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :--------------------------------------------------------: |
| **G-01** | **Zero Exploitable XSS / Injection Vulnerabilities**                |          **FAIL**          | `DEF-001` (P0): `sanitizeLandingHtml` regex bypassed by `<a/href="javascript:...">` & `<iframe/srcdoc=...>`.                                                                                                                                                                                            |                     No (Security fix)                      |
| **G-02** | **Customer Lead & Application Data Integrity**                      |          **FAIL**          | `DEF-002` (P0): Repeat enquiry within 30m overwrites `leads.amount` on applied lead & silently drops 2nd application.<br>`DEF-005` (P1): `81–100` char name / `61–80` char city causes `HTTP 500` (`22001`).                                                                                            |     Yes (Workflow rule on multi-application handling)      |
| **G-03** | **All Advertised Loan & Card Journeys Functional**                  |          **FAIL**          | `DEF-006` (P1): Credit Cards flow (`tenureMonths: 0`) always returns `0` offers and `₹0` eligibility.<br>`DEF-026` (P2): `dobSchema` (`21–65`) rejects `18–20` & `66–70` ages advertised in catalogue.                                                                                                  |  **YES** (Enable card matching vs pause Credit Cards CTA)  |
| **G-04** | **DPDP Consent & PII Minimization Compliance**                      |          **FAIL**          | `DEF-004` (P1): `/callbacks` inserts unconsented `purpose='contact'` rows; `/partners` & `/grievances` capture 0 consents.<br>`DEF-003` (P1): `/admin/queues/credit-score` exposes bulk plaintext PAN to `agent` role.<br>`DEF-020` (P2): No consent withdrawal mechanism or separate marketing toggle. |      **YES** (Legal/Privacy approval on consent copy)      |
| **G-05** | **Counsel-Approved Legal Identity, Terms & Privacy Policy**         |          **FAIL**          | `DEF-008` (P1): `/privacy` & `/terms` show `"Draft for legal review..."` banner; CIN, registered address, and Grievance Officer contact default to `"Published on appointment"`.                                                                                                                        |         **YES (Mandatory Owner + Legal Sign-Off)**         |
| **G-06** | **Accurate Customer-Facing Claims (RBI Digital Lending)**           |          **FAIL**          | `DEF-009` (P1): UI promises email confirmations (`StepDone`, `PartnerForm`), advisor SMS (`CallbackForm`), and free credit reports (`Hero`, `/credit-score`) not implemented in backend.                                                                                                                |    **YES** (Remove copy vs integrate email/SMS/bureau)     |
| **G-07** | **Staff Authentication, RBAC & Session Controls**                   |          **FAIL**          | `DEF-012` (P1): Account lockout password oracle (`401` vs `423`).<br>`DEF-015` (P2): Missing `requireAdmin` on `GET /admin/lenders` & `/rate-cards`.<br>`DEF-027` (P2): Hidden logout button on Admin mobile & collapsed SEO sidebar.                                                                   |                             No                             |
| **G-08** | **Zero Critical / High Dependency Vulnerabilities**                 |          **FAIL**          | `DEF-011` (P1): `pnpm audit` reports 1 Critical + 1 High in `cross-spawn@7.0.3` and 2 Moderate in `minimatch`.                                                                                                                                                                                          |                             No                             |
| **G-09** | **Canonical Domain (`https://www.deepfinserv.in`) & Technical SEO** |          **FAIL**          | `DEF-007` (P1): Nginx & `deploy.yml` enforce `https://deepfinserv.in` (apex) instead of `https://www.deepfinserv.in`.<br>`DEF-014` (P1): Raw HTML tags visible in SEO landing FAQs.<br>`DEF-028` / `DEF-029` (P2): Missing `og:image`/`twitter:image`; `noindex` pages in `sitemap.xml`.                | **YES** (Confirm DNS + SSL SANs cover both `www` and apex) |
| **G-10** | **Git Working Tree Cleanliness & Incident Redaction**               |          **FAIL**          | `DEF-013` (P1): 126+ uncommitted working-tree entries (including migrations `006–008` & `db-guard.ts`) + staging incident identifiers in `STEP_02B_STAGING_DATA_INCIDENT_REPORT.md`.                                                                                                                    |    **YES** (Approve commit split & incident redaction)     |
| **G-11** | **Gated CI/CD Pipeline, Safe Rollback & Backups**                   |          **FAIL**          | `DEF-010` (P1): `deploy.yml` has zero CI gates; `deploy.sh` cuts over traffic & runs migrations before health checks with no rollback or RDS snapshot verification.                                                                                                                                     | **YES** (Configure GitHub `production` required reviewers) |
| **G-12** | **Database TLS & Non-Prod Safety Guards**                           | **PASS (with P2 caveats)** | `rejectUnauthorized: true` enforced in `db.ts:27` and `db-guard.ts` protects non-prod (`6/6` guard suites pass). Fix `seo_locations`/`seo_landing_pages` uniqueness (`DEF-021`) and `--readonly-db` audit crash (`DEF-023`).                                                                            |                             No                             |

---

## 2. External Dependencies & Owner Sign-Offs Required Before Go-Live

1. **Legal & Regulatory Sign-Off (Owner + Counsel)**:
   - Approved final **Privacy Policy** and **Terms of Use** (removing `draft` banner).
   - Registered corporate entity name, CIN, registered office address, customer support phone/email, and appointed **Grievance Redressal Officer** name/email/phone (`NEXT_PUBLIC_COMPANY_*` & `NEXT_PUBLIC_GRIEVANCE_*`).
   - Verified list of active RBI-regulated Banks/NBFCs with valid DSA/LSP agreements (`is_sample = false` in production `lenders` table; **never** run `seedSamples` in production).
2. **External Provider Provisioning (Owner + DevOps)**:
   - DLT-registered Indian **SMS OTP gateway** (`OTP_PROVIDER=http`, `OTP_WEBHOOK_URL`, `OTP_API_KEY`, `OTP_ECHO=false`).
   - Decision on **Transactional Email / Advisor SMS** (integrate SES/SendGrid or remove confirmation claims per `DEF-009`).
   - Decision on **Credit Bureau** (`BUREAU_PROVIDER=none` kept with honest copy, or licensed bureau integration completed).
3. **Infrastructure & Release Governance (Owner + DevOps)**:
   - Let's Encrypt / ACM TLS certificate covering **both** `www.deepfinserv.in` and `deepfinserv.in`, with Nginx `301`-redirecting apex -> `https://www.deepfinserv.in`.
   - AWS SSM Parameter Store secrets (`32+` byte random `DATA_ENCRYPTION_KEY`, `HASH_PEPPER`, `TOKEN_SECRET`, RDS credentials, `DATABASE_SSL=true`, `DATABASE_CA_FILE`).
   - Verified automated **RDS snapshot + restore drill** before enabling production traffic.
   - GitHub Actions `production` environment protection rule with mandatory owner approval.

---

## 3. Staging vs Production Readiness Summary

- **Ready for Staging Today?**: **`NO-GO`** — Staging deployment requires committing the 126-file working tree safely (after redacting `DEF-013` incident identifiers), fixing `DEF-001` (Stored XSS), `DEF-002` (30m lead/application corruption), `DEF-005` (`varchar` `500` crash), and gating `deploy.yml` on `ci.yml` (`DEF-010`). Once those 5 items land (~1–2 engineering days), the product is ready for **Conditional Staging GO** (`NEXT_PUBLIC_ALLOW_INDEXING=false`).
- **Ready for Production Today?**: **`NO-GO`** — All **2 P0** and **12 P1** defects plus owner legal/provider sign-offs (`G-01` through `G-11`) must be completed and re-verified before public launch.
