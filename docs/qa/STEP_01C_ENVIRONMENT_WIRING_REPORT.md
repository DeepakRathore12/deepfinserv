# Step 1C: Production Environment Variable Wiring

**Date:** 2026-12-03
**Scope:** Pass the nine public company identity and contact variables through the production frontend build chain (Docker image, Docker Compose, GitHub Actions deploy workflow) and document the setup.
**Status:** Wiring complete and verified statically and by simulated builds. **Docker image builds and the real GitHub Actions workflow were NOT executed** (section 7). No real contact details were added anywhere.

---

## 1. Files inspected

- `infra/docker/frontend.Dockerfile`, `infra/docker/backend.Dockerfile` (head)
- `docker-compose.prod.yml`, `docker-compose.yml` (local)
- `.github/workflows/deploy.yml`, `.github/workflows/ci.yml`
- `.env.example` (root, Docker stack), `apps/frontend/.env.example`
- `.dockerignore` (root; the only one), `.gitignore`
- `ecosystem.config.cjs`, `infra/scripts/deploy.sh`
- `infra/nginx/prod-https.conf.template`, `prod-http.conf.template`, `dkfinance.conf`, `infra/scripts/init-ssl.sh`
- `docs/deployment.md` (PM2 + CI route), `docs/deployment-docker.md` (Docker route)
- `apps/frontend/src/lib/site.ts` (consumer of the variables)
- Previous reports: `FINAL_RELEASE_READINESS_REPORT.md`, `STEP_01_COMPANY_IDENTITY_REPORT.md`

Two production routes exist, and both are now covered:

1. **Docker route:** `docker compose -f docker-compose.prod.yml build web` using the root `.env`.
2. **PM2 route:** GitHub Actions `deploy.yml` builds in CI, ships a tarball, `deploy.sh` reloads PM2.

## 2. Files changed

| File                                            | Change                                                                                                     |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `infra/docker/frontend.Dockerfile`              | Added 9 `ARG NEXT_PUBLIC_*=` (empty default) in the build stage, before `pnpm --filter @dk/frontend build` |
| `docker-compose.prod.yml`                       | Added 9 `web.build.args`, each `${NAME:-}` (empty when unset)                                              |
| `.github/workflows/deploy.yml`                  | Added 9 variables to the `Build` step `env`, each `${{ vars.NAME }}`                                       |
| `.env.example` (root)                           | Added an optional, empty, documented section for the 9 variables, with a "never put secrets here" warning  |
| `docs/deployment.md`                            | Added "GitHub variables for the public company details" with a table and the rebuild instruction           |
| `docs/deployment-docker.md`                     | Added "Company identity and contact details (optional)" and extended the "rebuild web after editing" list  |
| `docs/qa/STEP_01C_ENVIRONMENT_WIRING_REPORT.md` | This report                                                                                                |

`apps/frontend/.env.example` already documented the nine variables from Step 1 and was not changed. Not changed: `docker-compose.yml` (local; its `web` build gets empty defaults, which shows the pending state), `ci.yml`, `.dockerignore`, `ecosystem.config.cjs`, `deploy.sh`, nginx, backend, database, auth or any business logic.

## 3. Variables wired

All nine are optional and default to empty, which keeps the existing hidden / pending fallback.

| Variable                             | Dockerfile ARG | Compose build arg | deploy.yml build env |
| ------------------------------------ | -------------- | ----------------- | -------------------- |
| `NEXT_PUBLIC_LEGAL_ENTITY_NAME`      | yes            | yes               | yes                  |
| `NEXT_PUBLIC_CONTACT_PERSON`         | yes            | yes               | yes                  |
| `NEXT_PUBLIC_CONTACT_ADDRESS`        | yes            | yes               | yes                  |
| `NEXT_PUBLIC_CONTACT_PHONE`          | yes            | yes               | yes                  |
| `NEXT_PUBLIC_CONTACT_WHATSAPP`       | yes            | yes               | yes                  |
| `NEXT_PUBLIC_CONTACT_EMAIL`          | yes            | yes               | yes                  |
| `NEXT_PUBLIC_BUSINESS_HOURS`         | yes            | yes               | yes                  |
| `NEXT_PUBLIC_GRIEVANCE_OFFICER_NAME` | yes            | yes               | yes                  |
| `NEXT_PUBLIC_GRIEVANCE_EMAIL`        | yes            | yes               | yes                  |

Design notes:

- **Names:** I kept the full `NEXT_PUBLIC_*` names in the root `.env` and in GitHub, instead of short aliases like the existing `GTM_ID`. That avoids a mapping layer and matches the names in your brief and in `site.ts`. The older variables keep their existing short names.
- **Build time:** `NEXT_PUBLIC_*` values are inlined by Next.js during `next build`, so they are passed as Docker build args and as CI build env. They are deliberately **not** added to the runtime `environment:` of `web`, the `api` service, SSM, or `/etc/dkfinance/web.env`, because runtime values cannot change them. A static check confirmed none of the nine leaks into the `api` service environment.
- **Variables, not secrets:** the values are public (compiled into the browser bundle), so GitHub **variables** are used, never `secrets.*`. Backend secrets (`DATA_ENCRYPTION_KEY`, `HASH_PEPPER`, `TOKEN_SECRET`, `DATABASE_URL`, `MSG91_*`) are untouched and not exposed through any `NEXT_PUBLIC_` name.
- **`.env.local` exclusion:** unchanged and already effective. Root `.dockerignore` excludes `**/.env.*` (this matches `apps/frontend/.env.local`) and `**/.env`, keeping only `!**/.env.example`. In CI, `.env.local` is gitignored so a fresh checkout never has it. I also searched the local `.next/standalone` output, which was built while `apps/frontend/.env.local` exists on this machine: it contains no `.env*` files. The Docker-side exclusion is by inspection only (no daemon to run a build).
- **Local development:** unchanged. `apps/frontend/.env.local` and `pnpm dev` need nothing new; with no variables the site shows the pending state.

## 4. GitHub variables and secrets required

**Repository or `production` environment variables** (Settings -> Secrets and variables -> Actions -> Variables). All optional; leave unset until the owner confirms. Use the exact names; formats are in `docs/deployment.md`.

- `NEXT_PUBLIC_LEGAL_ENTITY_NAME`
- `NEXT_PUBLIC_CONTACT_PERSON`
- `NEXT_PUBLIC_CONTACT_ADDRESS`
- `NEXT_PUBLIC_CONTACT_PHONE`
- `NEXT_PUBLIC_CONTACT_WHATSAPP`
- `NEXT_PUBLIC_CONTACT_EMAIL`
- `NEXT_PUBLIC_BUSINESS_HOURS`
- `NEXT_PUBLIC_GRIEVANCE_OFFICER_NAME`
- `NEXT_PUBLIC_GRIEVANCE_EMAIL`

**No new secrets are required.** Existing, unchanged: secrets `DEPLOY_SSH_KEY`, `DEPLOY_HOST`, `DEPLOY_KNOWN_HOSTS`; variables `GTM_ID`, `GSC_VERIFICATION`.

**Docker route:** put the same nine names in the server's `.env` (root `.env.example` shows where), then `docker compose build web && docker compose up -d`.

After changing any of them, a rebuild (Deploy workflow re-run, or `docker compose build web`) is required.

## 5. Canonical hostname discrepancy

The facts found in the repository:

| Where                                                 | Host used                                                                         |
| ----------------------------------------------------- | --------------------------------------------------------------------------------- |
| `apps/frontend/.env.example`                          | `https://www.deepfinserv.in` (`NEXT_PUBLIC_SITE_URL`)                             |
| Root `.env.example`                                   | `DOMAIN=deepfinserv.in`, `SITE_URL=https://deepfinserv.in`                        |
| `.github/workflows/deploy.yml`                        | `NEXT_PUBLIC_SITE_URL: https://deepfinserv.in` (hardcoded)                        |
| `infra/nginx/prod-https.conf.template` (Docker route) | `www.${DOMAIN}` redirects 301 to `https://${DOMAIN}` (apex); apex serves the site |
| `infra/nginx/dkfinance.conf` (PM2 route)              | `www.deepfinserv.in` redirects 301 to `https://deepfinserv.in`                    |
| `docs/deployment*.md`, `init-ssl.sh`                  | apex `deepfinserv.in`; certificate requested for both apex and `www`              |

**Assessment:** every deployed path (CI, Nginx, Docker, docs) treats the **apex `https://deepfinserv.in`** as the canonical, serving host, and redirects `www` to it. Only `apps/frontend/.env.example` names `www`. Why it matters: `NEXT_PUBLIC_SITE_URL` feeds canonical tags, the sitemap, `robots.txt`, Open Graph URLs, JSON-LD and `metadataBase`. If someone copies that example into a build, canonical and sitemap URLs would point at `www`, which Nginx redirects to the apex. That is a canonical/redirect conflict that hurts SEO and can cause CORS (`CORS_ORIGINS` is the apex `SITE_URL`) problems.

**Recommendation (not applied):** pick one host and make all of the following agree: `apps/frontend/.env.example`, root `.env.example` (`SITE_URL`), the `NEXT_PUBLIC_SITE_URL` value in `deploy.yml` (ideally move it to a GitHub variable so it is not hardcoded), the Nginx redirect direction, and the DNS and certificate. The current deployed configuration already favours the apex, so the smallest change would be to align `apps/frontend/.env.example` to the apex. If the owner prefers `www`, Nginx redirects, `SITE_URL`, `CORS_ORIGINS` and `deploy.yml` all need to flip together.

**Status: PENDING OWNER CONFIRMATION.** I did not change any host value in this step.

## 6. Commands executed

| Command                                                                                                                                                 | Purpose                                                                                                                                                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docker compose --env-file <temp dummy env> -f docker-compose.prod.yml config` (twice)                                                                  | Validate compose syntax and see resolved build args, with the nine unset and with the nine set to fake values                                                                                                                                   |
| `docker compose -f docker-compose.yml config -q`                                                                                                        | Validate local compose file                                                                                                                                                                                                                     |
| `docker info`, `docker buildx build --check -f infra/docker/frontend.Dockerfile .`                                                                      | Try Dockerfile validation / daemon                                                                                                                                                                                                              |
| `python qa-step1c-check.py` (temporary script, since deleted)                                                                                           | Parse `deploy.yml` and compose with PyYAML; check all nine are wired consistently across workflow, compose, Dockerfile, `site.ts` and both `.env.example` files; check no `secrets.` use, no leak into the `api` env, no old placeholder values |
| `pnpm --filter @dk/frontend build` three times with `NEXT_PUBLIC_*` set to empty strings, to fake values, then unset; plus once with only the phone set | Propagation check: inspect prerendered `.next/server/app/contact.html` and `index.html`                                                                                                                                                         |
| `pnpm --filter @dk/frontend typecheck`, `lint`, `test`                                                                                                  | Frontend checks                                                                                                                                                                                                                                 |
| `npx prettier --check` on edited files; `npx prettier --check .` (repo-wide); `npx prettier --write docs/deployment.md`                                 | Formatting                                                                                                                                                                                                                                      |
| `git show HEAD:<file>` piped through prettier                                                                                                           | Check whether doc formatting issues pre-existed                                                                                                                                                                                                 |

No `docker build`, `docker compose up`, deployment, AWS or database command was run. Temporary env/script files were deleted; fake test values were only ever set as process environment variables and never written to a tracked file.

## 7. Actual test results

| Check                                                                             | Result                                                                                                                                                                                                                                                                                                                            |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend typecheck                                                                | **PASS**, 0 errors                                                                                                                                                                                                                                                                                                                |
| Frontend lint                                                                     | **PASS**, 0 errors, 0 warnings                                                                                                                                                                                                                                                                                                    |
| Frontend unit tests                                                               | **PASS**, 9/9                                                                                                                                                                                                                                                                                                                     |
| `docker compose -f docker-compose.prod.yml config`                                | **PASS**: valid; with nothing set all nine resolve to `""`; with fake values all nine resolve to the supplied values                                                                                                                                                                                                              |
| `docker compose -f docker-compose.yml config` (local)                             | **NOT TESTED**: it needs a developer-local `.env.docker` file that does not exist on this machine (an existing requirement, file not modified)                                                                                                                                                                                    |
| Workflow validation                                                               | **PARTIAL**: `deploy.yml` parses as valid YAML and every one of the 9 variables maps to `${{ vars.<same name> }}` in the `Build` step, with none using `secrets.`. `actionlint` and `act` are not installed, so semantic GitHub Actions linting was **NOT TESTED**                                                                |
| Static wiring consistency check                                                   | **PASS**: 9/9 in `deploy.yml`, 9/9 compose build args, 9/9 Dockerfile ARGs all before the build `RUN`, `site.ts` reads 9/9, both `.env.example` files document 9/9 empty, no contact var in the `api` environment, no old placeholder values in any wiring file                                                                   |
| Propagation, nine set to empty strings (what Compose and Actions pass when unset) | **PASS**: build succeeded (48/48 pages), `/contact` shows "contact details are being finalised", 0 `tel:`/`mailto:`/`wa.me` links                                                                                                                                                                                                 |
| Propagation, nine set to fake values                                              | **PASS**: build succeeded; address, formatted phone, email, grievance officer, grievance email, hours and `wa.me` link all appear in the prerendered `/contact` page                                                                                                                                                              |
| Propagation, phone only                                                           | **PASS**: header `tel:` link present on the home page; **PASS** after restore: default build has no `tel:` link and no fake values                                                                                                                                                                                                |
| Prettier on edited `deploy.yml`, `docker-compose.prod.yml`, `docs/deployment.md`  | **PASS** (I re-formatted `docs/deployment.md`, which was clean before my edit)                                                                                                                                                                                                                                                    |
| Prettier on `docs/deployment-docker.md`                                           | **FAIL, pre-existing**: it was already not Prettier-clean at `HEAD` before this step, so I did not reformat it (that would add unrelated diff noise)                                                                                                                                                                              |
| `docker build` of the frontend image                                              | **BLOCKED**: the Docker daemon is not running on this machine (`dockerDesktopLinuxEngine` pipe missing). The Dockerfile ARG to `next build` path was therefore simulated by setting the same variables as environment for `next build`, which is what Docker's `ARG` does inside a `RUN`; it was not proven in a real image build |
| `docker buildx build --check`                                                     | **BLOCKED**: needs the daemon                                                                                                                                                                                                                                                                                                     |
| Real GitHub Actions run / deployment                                              | **NOT TESTED** (and not allowed in this step)                                                                                                                                                                                                                                                                                     |

## 8. Remaining blockers

1. **Docker image build not verified:** needs a machine or CI runner with a working Docker daemon. Run `docker compose -f docker-compose.prod.yml build web` (with a test `.env`) and confirm the values appear in the built site before relying on this.
2. **Real workflow run not verified:** set the GitHub variables and run the Deploy workflow (or a dry-run branch) in a safe environment. Consider adding `actionlint` to CI.
3. **Owner inputs still missing:** the real values for all nine variables (legal entity, address, phone, WhatsApp, email, hours, Grievance Officer name and mailbox). Until set, the site correctly shows the pending state. A named Grievance Officer is an RBI expectation for a DSA; counsel should confirm what must be shown at launch.
4. **Canonical host:** pending owner confirmation (section 5).
5. **Production indexing is already enabled in the workflow:** `deploy.yml` hardcodes `NEXT_PUBLIC_ALLOW_INDEXING: 'true'`, so a Deploy run today would make the site indexable, while the Docker route defaults to `false`. I did not change this (you asked me not to enable indexing, and it is pre-existing behaviour), but it conflicts with the plan to stay non-indexable until launch. Recommend deciding whether the workflow should read it from a variable defaulting to `false`.
6. **CI formatting gate will fail:** `ci.yml` runs `pnpm exec prettier --check .`, and the repo-wide check currently reports **45 files** with formatting issues (a mix of pre-existing and earlier-work files, including `docs/deployment-docker.md`). This is unrelated to Step 1C but will block the CI `verify` job on any PR or push to `main` until fixed.
7. **Brand casing:** this report uses **DeepFinserv** as requested. The site and existing docs use `DeepFinServ`; no code or existing documentation was changed.
8. **Unchanged earlier blockers:** `/privacy` and `/terms` legal review, DSA and logo authorisations, MSG91 / bureau / lender credentials, AWS and Nginx staging verification, dependency advisories, Node >=22 runtime, CRM scope decision. Step 1C did not address these and did not start the next remediation step.
