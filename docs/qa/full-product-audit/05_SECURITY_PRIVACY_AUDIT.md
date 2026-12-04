# 05 — Security & Privacy Audit Report

- **Audit Date**: 2026-12-04
- **Methodology**: Defensive white-box code audit + safe local exploit verification (OWASP Top 10:2021, RBI Digital Lending Guidelines, India DPDP Act 2023) against isolated local services (`127.0.0.1`). Zero attacks or probes executed against live/staging systems.

---

## 1. OWASP Top 10 (2021) Assessment Matrix

| OWASP Category                          |         Status          | Evidence & Audit Findings                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| :-------------------------------------- | :---------------------: | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A01: Broken Access Control**          |        **FAIL**         | **1.** `GET /api/v1/admin/queues/credit-score` exposes bulk decrypted plaintext PAN/mobile/name to `agent` role with `entity_id: null` (`DEF-003`, P1).<br>**2.** `GET /api/v1/admin/lenders` and `GET /api/v1/admin/rate-cards` omit `requireAdmin` (`DEF-015`, P2).<br>**3.** Public IDOR protected: `GET /leads/:id/offers` and `POST /applications` cryptographically bind `leadId` inside the HMAC OTP token (`public.test.ts` verified `403` on cross-lead access).                                                         |
| **A02: Cryptographic Failures**         | **PASS (with P3 note)** | AES-256-GCM (96-bit random IV + 128-bit tag), HMAC-SHA-256 blind indexes, Argon2id staff passwords, CSPRNG OTPs, `rejectUnauthorized: true` DB TLS, 32-byte startup entropy assertions (`env.ts`). Only lacks key-version prefix for rotation (`DEF-047`, P3).                                                                                                                                                                                                                                                                    |
| **A03: Injection (SQLi / XSS)**         |  **FAIL (Stored XSS)**  | **SQLi: PASS** — Zero raw string interpolation in SQL; all `db.raw` calls use static DDL or `?` bindings (`seo/routes.ts:380`, `public/routes.ts:104`), and `escapeLike()` escapes `%`, `_`, `\` (`admin/routes.ts:29`).<br>**XSS: FAIL (`DEF-001`, P0)** — Regex HTML sanitizer in `sanitize-html.ts:68` & `LandingEditor.tsx:95` bypassed by `<a/href="javascript:alert(1)">` and `<iframe/srcdoc="&#60;script&#62;alert(1)&#60;/script&#62;">`, rendered via `dangerouslySetInnerHTML` under `script-src 'unsafe-inline'` CSP! |
| **A04: Insecure Design**                |        **FAIL**         | **1.** 30m lead reuse mutates applied leads & drops subsequent applications (`DEF-002`, P0).<br>**2.** Silent fabrication of `purpose='contact'` consent on `/callbacks` (`DEF-004`, P1).<br>**3.** Replayable `/otp/verify` token & pre-SMS quota burn (`DEF-017`, P2).                                                                                                                                                                                                                                                          |
| **A05: Security Misconfiguration**      |        **AMBER**        | Next.js CSP allows `'unsafe-inline'` scripts; Express `helmet` disables CSP (`app.ts:25`); Nginx `location /_next/static/` drops server-level security headers due to `add_header` inheritance (`DEF-040`, P3); missing CSRF `Origin` validation (`DEF-019`, P2). CORS (`app.ts:27-34`) strictly allowlists `env.CORS_ORIGINS` (never `*` with credentials).                                                                                                                                                                      |
| **A06: Vulnerable Components**          |        **FAIL**         | `pnpm audit` failed (`exit 1`): **1 Critical** (`GHSA-ghv9-86vm-4v8m`) and **1 High** (`GHSA-m6qr-m48x-3xhh`) in `cross-spawn@7.0.3` (`apps/backend > argon2 > cross-env > cross-spawn`), plus **2 Moderate** in `minimatch@9.0.5` (`DEF-011`, P1).                                                                                                                                                                                                                                                                               |
| **A07: Identification & Auth Failures** |        **FAIL**         | **Staff Lockout Password Oracle (`DEF-012`, P1)**: `argon2.verify()` runs before checking `locked_until` (`admin/auth.ts:39-43`), returning `401` on wrong password vs `423` on right password during lockout! Also `MemoryStore` rate limiters double under PM2 cluster and lack Nginx `/admin/auth/login` edge limit (`DEF-018`, P2).                                                                                                                                                                                           |
| **A08: Software & Data Integrity**      |        **FAIL**         | `deploy.yml` deploys without CI checks (`DEF-010`, P1); `backend.Dockerfile:23` fetches RDS CA via `ADD` without SHA-256 verification & `certbot:latest` is unpinned (`DEF-033`, P2); `/seo/media` trusts base64 MIME label without magic-byte inspection (`DEF-040`, P3).                                                                                                                                                                                                                                                        |
| **A09: Security Logging & Monitoring**  |        **AMBER**        | Pino redacts `authorization`, `cookie`, `*.pan`, `*.mobile`, `*.email`, `*.code`, `*.password` (`logger.ts:11-23`), **but** failed staff logins, lockouts, and logouts are absent from `audit_log` (`DEF-016`, P2) and read-only DB mode crashes `audit()` (`DEF-023`, P2).                                                                                                                                                                                                                                                       |
| **A10: SSRF**                           |        **PASS**         | Outbound server fetches exist only in `otp.provider.ts` (`env.OTP_WEBHOOK_URL`) and `bureau.provider.ts` (`env.BUREAU_ENDPOINT`), both strictly controlled by server-side env vars. User-supplied image/canonical URLs (`featuredImage`, `ogImage`, `coverUrl`) are never fetched server-side.                                                                                                                                                                                                                                    |

---

## 2. Detailed P0 & P1 Security Findings

### 2.1 `DEF-001` (P0) — Stored XSS Filter Bypass in SEO Landing Page HTML Sanitizer

- **Vulnerable Code**:
  - Backend: `apps/backend/src/modules/seo/sanitize-html.ts:68`
  - Frontend Editor Preview: `apps/frontend/src/components/seo/LandingEditor.tsx:95`
  - Public Render Sinks: `apps/frontend/src/app/(site)/[product]/[[...location]]/page.tsx:91,117,123`
  - CSP Policy: `apps/frontend/next.config.ts:12` (`script-src 'self' 'unsafe-inline' ...`)
- **Technical Mechanism**:
  `sanitizeLandingHtml()` uses a hand-rolled regex `/<\/?([a-z0-9]+)(\s[^>]*)?>/gi` that expects **whitespace (`\s`)** after the tag name (`[a-z0-9]+`). In the WHATWG HTML5 tokenizer specification, `/` (`U+002F SOLIDUS`) in tag-open state is treated as a valid attribute separator (`<tag/attr="val">`). Because `/` does not match `\s`, the regex fails to match `<a/href="javascript:alert(1)">` or `<iframe/srcdoc="&#60;script&#62;alert(1)&#60;/script&#62;">` (and HTML character entities bypass `<script` substring stripping on line `58`).
- **Empirical Reproduction Output**:
  - Input 1: `<a/href="javascript:alert(1)">click</a>` -> `sanitizeLandingHtml` output: **`<a/href="javascript:alert(1)">click</a>`** (`bypass1: true`)
  - Input 2: `<iframe/srcdoc="&#60;script&#62;alert(1)&#60;/script&#62;"></iframe>` -> `sanitizeLandingHtml` output: **`<iframe/srcdoc="&#60;script&#62;alert(1)&#60;/script&#62;">`** (`bypass2: true`)
- **Impact**: Any compromised `seo_manager` account (or reflected paste into the editor) can inject persistent JavaScript onto public loan landing pages (`https://www.deepfinserv.in/personal-loan/...`) where customers enter mobile numbers, OTPs, income, and PAN numbers, as well as inside the authenticated `/seo` preview pane where `admin` users browse (`SameSite=Strict` `dk_staff` session actions can be invoked via `fetch('/api/v1/admin/...', { credentials: 'include' })`!).
- **Remediation**: Replace regex sanitization on both backend and frontend with `sanitize-html` or `isomorphic-dompurify` configured with an explicit tag/attribute/scheme allowlist (`http:`, `https:`, `mailto:`, `/`).

### 2.2 `DEF-012` (P1) — Account Lockout Password-Verification Timing & Status Oracle

- **Vulnerable Code**: `apps/backend/src/modules/admin/auth.ts:32-52`
- **Technical Mechanism**:
  ```ts
  const user = await db('staff_users').whereRaw('lower(email) = ?', [body.email.toLowerCase()]).first();
  const hash = user?.password_hash ?? DUMMY_HASH;
  const valid = await argon2.verify(hash, body.password); // <-- runs BEFORE lockout check!
  if (!user || !user.active || !valid) { ... throw new AppError(401, ...); }
  if (user.locked_until && new Date(user.locked_until).getTime() > Date.now()) {
    throw new AppError(423, 'ACCOUNT_LOCKED', 'Too many failed attempts...');
  }
  ```
- **Empirical Reproduction**: Locked `locktest@deepfinserv.test` via 5 failed attempts (`[401, 401, 401, 401, 401]`). During the active 15-minute lockout window, submitting a wrong password returned **`401`**, whereas submitting the valid password returned **`423`** (`lockedRightPwStatus: 423`, `oracleConfirmed: true`)! Additionally, line `51` resets `failed_logins: 0` when setting `locked_until`.
- **Remediation**: Check `user?.locked_until > now` **after** running dummy/constant-time work (or return a uniform `423` for **any** password attempt against a locked account without revealing whether the password matched).

### 2.3 `DEF-003` (P1) — Bulk Unmasked PAN & Customer PII Exposure to `agent` Role

- **Vulnerable Code**: `apps/backend/src/modules/admin/routes.ts:346-360`
- **Finding**: While `GET /admin/leads/:id` (`line 183`) masks PAN via `maskPan(decrypt(app.pan_enc))` (`XXXXXX5678K`), `GET /admin/queues/credit-score` returns `pan: decrypt(r.pan_enc)` (`FGHIJ5678K`), `full_name: decrypt(r.full_name_enc)`, and `mobile: decrypt(r.mobile_enc)` in 25-row pages to any `agent` user and writes a single `audit_log` entry with `entity_id: null`.

---

## 3. Privacy, Public Form KYC Minimization & Git Secret Hygiene

1. **Public Enquiry vs Full Application Data Minimization (VERIFIED)**:
   - Public unauthenticated forms (`/contact` Callback, `/partner` DSA Partner, `/grievance` Grievance, and `/apply` Step 1–2 Enquiry) collect **ONLY** name, mobile, city, email (partner), loan amount/income, or grievance message. **None** of the public enquiry forms collect PAN, Aadhaar, bank credentials, bank statements, or KYC documents.
   - Only `/apply` **Step 4** (`StepDetails.tsx`, gated behind OTP verification + lender offer selection + explicit bureau consent) collects PAN (`panSchema`) for regulated lender/bureau matching. Aadhaar, bank passwords, and KYC file uploads are **not collected anywhere** on the platform (`privacy/page.tsx` verified accurate on Aadhaar non-collection).
2. **Analytics / Advertising PII Audit (VERIFIED ZERO PII)**:
   - Inspected `apps/frontend/src/lib/analytics.ts` and every `track(...)` call site (`Hero.tsx`, `ApplyFlow.tsx`, `StepLoan.tsx`, `StepVerify.tsx`, `StepOffers.tsx`, `StepDetails.tsx`, `CallbackForm.tsx`): payloads contain **only** anonymous funnel metadata (`product`, `step`, `lenderCount`, `source`). Zero names, mobiles, emails, PANs, salaries, or reference numbers are ever sent to `window.dataLayer` or URL query strings. _(Only pre-consent event buffering `DEF-030` needs tightening.)_
3. **Git Secret & Staging Incident Hygiene (`DEF-013`, P1)**:
   - Scanned git history (`git log`) and working tree for API keys, AWS keys, private keys, and credentials: **0 live credentials or secret keys committed**. `.gitignore` excludes `.env` and `.env.*` (allowing only `.env.example`), and all `.env.example` secrets use `CHANGE_ME_...`.
   - **Action Required Before Next Git Commit**: Untracked `docs/qa/STEP_02B_STAGING_DATA_INCIDENT_REPORT.md` contains staging incident UUIDs, blind-index hash prefixes, and SQL snippets, and `docs/qa/QA_MASTER_PLAN.md:56` + `docs/qa/STEP_02A_PRETTIER_CI_FIX_REPORT.md:119` contain partial staging RDS host fragments. Redact or exclude those lines before committing.
