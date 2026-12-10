# DeepFinCorp

Lead generation and loan comparison site for DeepFinCorp, a Direct Selling Agent. People Get Loans
from partner lenders, verify their mobile, see offers ranked by APR and apply. Staff work the leads in a
private admin area.

```
apps/frontend   Next.js 16 (App Router, RSC), Tailwind 4, React Hook Form + Zod
apps/backend    Express 5, PostgreSQL 16 via Knex, argon2, pino
packages/shared Zod schemas, product catalogue, finance maths and the offer rule (used by both apps)
infra           Dockerfiles, Nginx, deploy scripts        .github/workflows  CI and deploy
```

## Run it locally

Needs Node 22, pnpm 10 and PostgreSQL 16.

```bash
pnpm install
createdb deepfincorp_dev && createdb dk_test && createdb dk_e2e   # or use docker compose (below)
cp apps/backend/.env.example apps/backend/.env  # then fill the three keys:
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
pnpm db:check                                    # confirms the local database is reachable (changes nothing)
pnpm --filter @dk/backend migrate
pnpm --filter @dk/backend seed --samples        # products + clearly labelled sample lenders
pnpm --filter @dk/backend staff:create you@deepfincorp.in "Your Name" admin
pnpm dev                                         # web on :3000, API on :4000 (proxied at /api/v1)
```

OTP codes are printed in the API log in development (`OTP_PROVIDER=console`). Staff sign in at `/admin`.

### Local database

Local development uses its own PostgreSQL database on your machine, never a shared one.

| Purpose                | Database          | Used by                                                        |
| ---------------------- | ----------------- | -------------------------------------------------------------- |
| Everyday development   | `deepfincorp_dev` | `pnpm dev`, `migrate`, `seed`, `staff:create`, `db:check`      |
| Unit and API tests     | `dk_test`         | `pnpm -r test` (`TEST_DATABASE_URL`)                           |
| End-to-end tests       | `dk_e2e`          | `pnpm e2e` (`E2E_DATABASE_URL`)                                |
| Staging and production | not for local use | the deployed environments, configured on the server (not here) |

Set up once (nothing is created or overwritten for you):

1. Create the databases: `createdb deepfincorp_dev`, `createdb dk_test`, `createdb dk_e2e`.
2. In `apps/backend/.env` (untracked; copy from `apps/backend/.env.example`) set
   `DATABASE_URL=postgres://localhost:5432/deepfincorp_dev`. If your PostgreSQL requires a login, write
   `postgres://USER:PASSWORD@localhost:5432/deepfincorp_dev` in your own `.env` only. Never commit it.
3. Run `pnpm db:check`, then the `migrate`, `seed --samples` and `staff:create` commands above.

If the `.env` you already have points `DATABASE_URL` at a remote (staging) database, change that line to the local URL
above by hand, after stopping any running `pnpm dev`. The tools never edit `.env` for you, and `pnpm dev` now refuses
to start with a remote database.

What `pnpm dev` (and `tsx`/`node` runs of the source, `migrate`, `seed`, `staff:create`, `db:check`) enforces:

- The database must be on this machine (`localhost`, `127.0.0.1` or `::1`). A remote host, a staging or production
  database name, a multi-host connection string, or a `host=`, `hostaddr=`, `port=` or similar override in the URL
  stops the process with a message that explains how to configure the local database. Passwords and full URLs are
  never printed.
- If the local database is not running, does not exist or rejects the login, the API stops with a plain message. It
  never falls back to another database.
- `migrate:rollback` only runs against a local database named `*_dev`, `*_test` or `*_e2e`, in every environment.
  `pnpm test` and `pnpm e2e` keep their own checks (`dk_test`, `dk_e2e`, local only) before they reset or truncate
  anything.
- Deployed builds (`node dist/server.js` under PM2 or Docker) are not affected and keep using the database configured
  on the server. The destructive-command check above does apply to them.

Rarely, an authorised person needs to run the local API against shared staging by hand. That is a deliberate
opt-in, never the default, never inherited by `pnpm dev`, tests or E2E, and never allowed for production. All three
parts are needed, set in your shell and not in `.env`:

```bash
export DEV_REMOTE_DB_HOST=<exact staging database host>
export DEV_REMOTE_DB_ACK=I_UNDERSTAND_THIS_WRITES_TO_STAGING
pnpm --filter @dk/backend dev:remote-staging
```

In PowerShell use `$env:DEV_REMOTE_DB_HOST = '...'` and `$env:DEV_REMOTE_DB_ACK = '...'` instead of `export`. The
database name or host must identify staging, and the API prints a warning banner when it starts. Any writes made
this way are real writes to the shared database.

To browse the shared database without writing, use `pnpm --filter @dk/backend dev:remote-staging:readonly`. It adds
`--readonly-db`, which starts every database session with `default_transaction_read_only=on`. Reads work; sign-in,
apply and callback writes fail. This is a soft control: it is not a database permission, and `migrate`, `seed` and
`staff:create` refuse to run in a read-only session. Those three commands also refuse any remote database unless
`DEV_REMOTE_DB_WRITE_ACK` is set to the separate approval phrase held by the owner.

`pnpm migrate:prod`, `seed:prod` and `staff:create:prod` are treated as workstation runs. They refuse a remote
database unless the full staging opt-in above is present, and never run against production. Deployments run
`node dist/...` directly and are unaffected.

The startup banner states whether sessions are read-only and whether TLS is on.

### Remote database over TLS

A remote staging session needs `DATABASE_SSL=true`, in addition to the three-part opt-in. Without it the run is refused
before any connection, because the password and the data would cross the network unencrypted. `DATABASE_SSL=true`
verifies the server certificate chain and the host name; there is no setting that turns that off.

- The database provider's CA certificate (PEM) must be trusted by Node. Get it from whoever runs the database and
  confirm the provider first. The project does not download or ship a CA.
- Set `NODE_EXTRA_CA_CERTS` to the file in the PowerShell session **before** starting the API. Node reads it once at
  start-up, so putting it in `.env` has no effect.
- `DATABASE_URL` may not contain `sslmode`, `sslrootcert`, `sslcert`, `sslkey`, `uselibpqcompat` (or `ssl`,
  `sslnegotiation`, `sslca`, `sslcrl`, `sslpassword`, `sslcompression`) when `DATABASE_SSL=true`. The driver would let
  them override verification, so the API stops with an error that names the parameter.
- `NODE_TLS_REJECT_UNAUTHORIZED=0` is refused for a remote staging run and whenever `DATABASE_SSL=true`.
- Connect with the exact host name on the server certificate, not an IP address or an alias.

```powershell
$env:NODE_EXTRA_CA_CERTS = 'C:\certs\<provider>-ca.pem'
$env:DATABASE_SSL = 'true'
$env:DEV_REMOTE_DB_HOST = '<exact staging database host>'
$env:DEV_REMOTE_DB_ACK = 'I_UNDERSTAND_THIS_WRITES_TO_STAGING'
pnpm --filter @dk/backend dev:remote-staging:readonly
```

Local databases are not affected: `DATABASE_SSL=false` stays the default for `localhost` and for the Docker `db`
service. On a connection failure the API explains certificate and network errors and what to do, without printing the
host, port, user or password of a remote database. For servers, see "Database TLS and the CA file" in
`docs/deployment.md`.

Full stack in containers: `docker compose up --build`, then run the migrate and seed commands shown at the
top of `docker-compose.yml`. The site is on http://localhost:8080.

## Checks

| Command                           | What it runs                                                                                                                                                                                                                               |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pnpm -r typecheck`               | TypeScript in every package                                                                                                                                                                                                                |
| `pnpm --filter @dk/frontend lint` | ESLint (Next, React hooks, jsx-a11y)                                                                                                                                                                                                       |
| `pnpm -r test`                    | Vitest: shared maths (12), backend API against a real database (29), frontend helpers and SEO (5)                                                                                                                                          |
| `pnpm e2e`                        | Playwright: apply, credit score and callback flows on desktop and mobile. Starts its own API (port 4100) and frontend (port 3100) against a local `dk_e2e` database and refuses to run against anything else. See "End-to-end tests" below |
| `pnpm -r build`                   | Next standalone build and the bundled API                                                                                                                                                                                                  |

### End-to-end tests

`pnpm e2e` is the only supported way to run Playwright. It creates fake customers and callback requests, so it is isolated on purpose:

- **Database:** `E2E_DATABASE_URL` (default `postgres://dk:dk@localhost:5432/dk_e2e`). It must be on this machine and named `*_test` or `*_e2e`; otherwise the run stops before connecting. `.env` files are not read. Create the database once, for example `createdb dk_e2e`.
- **Servers:** the script starts its own API on port 4100 and frontend on port 3100 (built into `.next-e2e`). If a port is busy it stops instead of reusing a server, so a running `pnpm dev` is never involved.
- **Guards:** the API refuses `NODE_ENV=test` or `OTP_ECHO=true` with a non-local database, and Playwright's global setup refuses to run unless the API reports test mode.
- **Data and cleanup:** test data is synthetic (`e2e/data.ts`). The schema is reset before the run and test rows are removed afterwards, only in the validated E2E database.
- `pnpm e2e -- --check` runs the safety checks without starting anything. Extra arguments are passed to Playwright, for example `pnpm e2e -- --project=desktop`.
- Set `E2E_BROWSER_CHANNEL=chrome` (or `msedge`) to use an installed browser instead of the one from `playwright install`.

## Before launch

These are business inputs the code cannot invent. The site shows visible placeholders until they are filled.

1. Lending partners and rate cards: add each lender DeepFinCorp has a signed agreement with, and its rate cards with
   the Key Fact Statement link, in `/admin/lenders` and `/admin/rate-cards`. Sample lenders are hidden in
   production automatically, so with no real cards the offer step shows "no match" and invites a call.
2. Business details: set the `NEXT_PUBLIC_CONTACT_*`, `NEXT_PUBLIC_LEGAL_ENTITY_NAME`,
   `NEXT_PUBLIC_BUSINESS_HOURS` and `NEXT_PUBLIC_GRIEVANCE_*` build variables (see
   `apps/frontend/.env.example`; parsed in `apps/frontend/src/lib/site.ts`). Unset fields are hidden on the site
   rather than shown as placeholders. The named grievance officer is an RBI requirement.
3. Legal pages: `/privacy` and `/terms` carry a draft notice. Have counsel review them, then remove
   `LegalDraftNotice`.
4. SMS: a DLT-registered sender and template with MSG91, then `OTP_PROVIDER=msg91`.
5. Credit bureau: with `BUREAU_PROVIDER=none` every score request goes to an advisor queue. An instant score
   needs a bureau contract (CIBIL, Experian, Equifax or CRIF) and an adapter in `modules/public/routes.ts`.
6. Analytics IDs and Search Console verification as build variables (see `docs/seo-analytics.md`).

More: [architecture](docs/architecture.md), [API](docs/api.md), [database](docs/database.md),
[security and compliance](docs/security.md), [SEO and analytics](docs/seo-analytics.md),
[deployment](docs/deployment.md).
