# 09 — DevOps & Deployment Audit Report

- **Audit Date**: 2026-12-04
- **Scope**: Repository-only inspection of Dockerfiles, `docker-compose.yml` / `docker-compose.prod.yml`, Nginx (`dkfinance.conf`, `prod-https.conf.template`), SSL/Certbot, PM2 (`ecosystem.config.cjs`), AWS deployment/SSM scripts (`deploy.sh`, `fetch-env.sh`, `bootstrap-ubuntu.sh`), RDS TLS CA handling, GitHub Actions (`ci.yml`, `deploy.yml`), health checks, logging, backup, and rollback gates.
- **Safety Verification**: **ZERO** access to AWS, EC2, RDS, SSM, or live infrastructure. Docker Desktop Linux daemon was not running on the workstation (`open //./pipe/dockerDesktopLinuxEngine: file not found`), so container runtime execution is marked `BLOCKED` and all configurations were audited statically line-by-line.

---

## 1. Dual Deployment Topology Analysis

The repository maintains two deployment patterns (`infra/`):

1. **Bare-Metal EC2 + PM2 + Host Nginx** (used by `.github/workflows/deploy.yml` + `infra/scripts/deploy.sh` + `infra/pm2/ecosystem.config.cjs` + `infra/nginx/dkfinance.conf`).
2. **Docker Compose + Containerized Nginx/Certbot** (`docker-compose.prod.yml` + `infra/docker/backend.Dockerfile` + `infra/docker/frontend.Dockerfile` + `infra/nginx/prod-https.conf.template`).

---

## 2. Critical & High DevOps / Release Gate Findings

### 2.1 `DEF-010` (P1) — Ungated Production Deployment & Unsafe Pre-Healthcheck Cutover

1. **Zero CI Prerequisite on `.github/workflows/deploy.yml` (`lines 3-10, 13-75`)**:
   - `deploy.yml` triggers directly on `push: tags: ['v*']` and `workflow_dispatch`.
   - It runs `pnpm install --frozen-lockfile` and `pnpm build`, then **immediately SCPs the release tarball to EC2 and runs `deploy.sh` without running `typecheck`, `lint`, `prettier`, `vitest`, `playwright`, or `pnpm audit`**! Pushing a `v*` tag bypasses `ci.yml` completely.
   - While `environment: production` is declared (`line 15`), repository config cannot guarantee GitHub Environment Required Reviewers are enabled; an explicit CI job dependency (`needs: [verify]`) is mandatory in workflow code.
2. **Unsafe Migration & Symlink Cutover Order in `infra/scripts/deploy.sh` (`lines 17-36`)**:
   - Line `18`: Runs `node .../cli.js migrate` against production RDS **with no pre-deploy RDS snapshot check**.
   - Line `22`: Atomically flips `/srv/dkfinance/current` symlink to `$RELEASE_DIR` and runs `pm2 startOrReload` **before** verifying the new release can even boot!
   - Lines `26-34`: Health checks (`127.0.0.1:4000/api/v1/health` and `127.0.0.1:3000/`) run **after** live traffic is already routed to the new symlink, with only a single `sleep 2` (no retry loop for PM2 startup) and **no automatic symlink rollback** to the previous release if `curl -fsS` fails!

### 2.2 `DEF-007` (P1) — Canonical Domain Mismatch Across Nginx & GitHub Actions

- `.github/workflows/deploy.yml:24` sets `NEXT_PUBLIC_SITE_URL: https://deepfinserv.in` (apex) and `NEXT_PUBLIC_ALLOW_INDEXING: 'true'` (`line 25`, `DEF-008`).
- Both `infra/nginx/dkfinance.conf:20-26` and `infra/nginx/prod-https.conf.template:20-28` `301`-redirect `https://www.deepfinserv.in` -> `https://deepfinserv.in`, inverting the required canonical domain **`https://www.deepfinserv.in`**.

---

## 3. Docker, Nginx, PM2, AWS SSM & TLS Audit Findings

### 3.1 Dockerfiles & Compose (`DEF-033`, P2)

- **Strengths**: Multi-stage builds (`node:22-alpine`), non-root runtime users (`USER node` in `backend.Dockerfile:29`, `USER nextjs` in `frontend.Dockerfile:27`), `docker-compose.prod.yml:25,47` binds `api` and `web` strictly to `127.0.0.1:4000` and `127.0.0.1:3000`.
- **Defects**:
  1. **Unverified Supply-Chain CA Download (`infra/docker/backend.Dockerfile:23`)**: `ADD https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem /etc/ssl/certs/rds-global-bundle.pem` fetches the root CA bundle at build time without a `sha256sum` verification step.
  2. **Hardcoded RDS CA Env Breaks Non-RDS TLS (`backend.Dockerfile:27`)**: Hardcodes `ENV DATABASE_CA_FILE=/etc/ssl/certs/rds-global-bundle.pem`, causing non-RDS managed Postgres TLS connections to fail CA verification unless overridden.
  3. **Unpinned Image & Missing Container Healthchecks (`docker-compose.prod.yml:71`)**: Uses `certbot/certbot:latest` (mutable tag) and omits `healthcheck:` / `deploy.resources.limits` on `api` and `web` services (`nginx` `depends_on: [api, web]` starts before apps are healthy).

### 3.2 AWS SSM Env Script, Host Node Version & PM2 (`DEF-034`, P2)

1. **Shell-Unsafe `.env` Serialization in `infra/scripts/fetch-env.sh:9-11`**:
   - Writes `(.Name | split("/") | last) + "=" + .Value` without quoting or escaping `.Value`. Any secret or password containing `#` (treated as inline comment by `dotenv`), spaces, quotes, or newlines is silently truncated/corrupted on EC2!
2. **PM2 Single-Instance Frontend (`infra/pm2/ecosystem.config.cjs:31-39`)**:
   - `dk-api` runs `instances: 2, exec_mode: 'cluster'` (note: doubles per-process `MemoryStore` rate limits — `DEF-018`), while `dk-web` runs `instances: 1, exec_mode: 'fork'` via `next start` (`DEF-043`), causing brief `502 Bad Gateway` blips during `pm2 reload` or worker crashes.
3. **Workstation Runtime Drift**:
   - Current machine default `node` is `v20.20.0` (`C:\Program Files\nodejs\node.exe`), whereas `package.json:5`, `.nvmrc`, `ci.yml`, `deploy.yml`, and Dockerfiles require **Node `>=22`**.

### 3.3 Nginx & SSL Configuration (`DEF-040`, P3 & `DEF-018`, P2)

- **TLS Protocol Posture**: Strong (`ssl_protocols TLSv1.2 TLSv1.3;`, Let's Encrypt fullchain/privkey, HTTP->HTTPS `301`).
- **Nginx `add_header` Inheritance Pitfall (`infra/nginx/dkfinance.conf:43-46, 69-72`)**:
  - Server-level `add_header` directives (`Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`) are **silently dropped by Nginx** inside `location /_next/static/` because line `70` defines `add_header Cache-Control ...`.
  - Additionally, Nginx sets `max-age=31536000; includeSubDomains` while Next.js (`next.config.ts:8`) sets `max-age=63072000; includeSubDomains; preload`, emitting **duplicate conflicting `Strict-Transport-Security` headers** on dynamic HTML responses!
- **Missing Nginx Login Rate Limit (`dkfinance.conf:48-67`)**:
  - `limit_req` is applied to `/api/v1/otp/` (`otp_zone`) and `/api/v1/(leads|applications|...)` (`write_zone`), **but `/api/v1/admin/auth/login` falls through to unrestricted `/api/`** at the Nginx edge!

### 3.4 Observability, Health Checks & Backups (`DEF-046`, P3)

- **Logging**: Structured JSON via Pino (`apps/backend/src/lib/logger.ts`) with PII redaction, written to stdout/PM2 logs (`max_memory_restart` set in PM2), **but no log rotation (`pm2-logrotate`), CloudWatch agent config, or error alerting/Sentry integration exists in `infra/`**.
- **Backups**: `docs/deployment.md` mentions RDS automated backups conceptually, **but zero pre-migration RDS snapshot script, restore runbook, or backup solution for `/uploads/seo` local media files exists in `infra/scripts/`**.
