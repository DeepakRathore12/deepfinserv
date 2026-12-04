# Deployment (AWS EC2 + RDS)

> Running everything in Docker on one EC2 server (database included)? Follow [deployment-docker.md](deployment-docker.md) instead. The rest of this page describes the PM2 + RDS route.

## One-time setup

1. RDS PostgreSQL 16, private subnet, encryption at rest, automated backups (14 days), `rds.force_ssl=1`.
   Security group allows 5432 only from the EC2 security group.
2. EC2 (t3.small is enough to start), Ubuntu 24.04, in a public subnet with an Elastic IP. Security group:
   80 and 443 from anywhere, 22 only from your office IP or use SSM Session Manager instead.
3. Instance role with `ssm:GetParametersByPath` and `kms:Decrypt` on `/dkfinance/prod/*`.
4. On the host:
   ```bash
   sudo adduser --system --group --home /srv/dkfinance dkfinance
   curl -fsSL https://deb.nodesource.com/setup_22.x | sudo bash - && sudo apt install -y nodejs nginx certbot python3-certbot-nginx
   sudo npm i -g pm2 && sudo -u dkfinance pm2 startup   # run the command it prints
   sudo cp infra/nginx/dkfinance.conf /etc/nginx/sites-available/ && sudo ln -s ../sites-available/dkfinance.conf /etc/nginx/sites-enabled/
   sudo certbot --nginx -d deepfinserv.in -d www.deepfinserv.in
   ```
5. SSM parameters (SecureString) under `/dkfinance/prod/api/`: `DATABASE_URL` (no `sslmode` or any other TLS
   parameter: with `DATABASE_SSL=true` the API refuses to start if the URL has one),
   `DATABASE_SSL=true`, `DATA_ENCRYPTION_KEY`, `HASH_PEPPER`, `TOKEN_SECRET`, `OTP_PROVIDER=msg91`,
   `MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID`, `CORS_ORIGINS=https://deepfinserv.in`, `COOKIE_SECURE=true`.
   Under `/dkfinance/prod/web/`: `API_INTERNAL_URL=http://127.0.0.1:4000/api/v1`.
   Then `sudo infra/scripts/fetch-env.sh`.
6. GitHub: create the `production` environment with required reviewers, and secrets `DEPLOY_SSH_KEY`,
   `DEPLOY_HOST`, `DEPLOY_KNOWN_HOSTS`; variables `GTM_ID`, `GSC_VERIFICATION`, plus the nine optional company
   contact variables listed below.

### Database TLS and the CA file

`DATABASE_SSL=true` makes the API verify the database server's certificate chain and host name. The chain is checked
against the CAs that Node.js trusts. A public CA is trusted already. A provider's own CA (Amazon RDS, a managed
service or a private CA) is not, so Node must be given that CA file in `NODE_EXTRA_CA_CERTS`.

**Node reads `NODE_EXTRA_CA_CERTS` once, when the process starts, before any env file is loaded.** Putting it in
`/etc/dkfinance/api.env` (or in SSM, which feeds that file) has no effect. It must be in the environment of the
process that starts Node. In this repository that is handled for you once the CA file exists on the host:

1. Get the CA certificate (PEM) from whoever runs the database. Do not assume the provider: confirm it first, and
   check the file against the provider's own documentation. For Amazon RDS that is the RDS CA bundle published by AWS
   for your region; for any other provider it is whatever they publish. The project does not download or ship a CA.
2. Copy it to the host as `/etc/dkfinance/db-ca.pem`, readable by the `dkfinance` user
   (`sudo install -m 644 -o root -g dkfinance <file> /etc/dkfinance/db-ca.pem`). Another path can be given with
   `DK_DB_CA_FILE`.
3. `ecosystem.config.cjs` adds `NODE_EXTRA_CA_CERTS` to the `dk-api` process environment when that file exists, and
   `infra/scripts/deploy.sh` exports it for the migration step. When the file does not exist, nothing changes.
4. Run the deploy again. `pm2 startOrReload ... --update-env` applies the new environment. Check with
   `pm2 env <id of dk-api> | grep NODE_EXTRA_CA_CERTS` and `curl -fsS http://127.0.0.1:4000/api/v1/health`.

Rules: connect with the exact host name that is on the server certificate (for Amazon RDS, the RDS endpoint, not a
custom alias or an IP address). Never use `sslmode=...` in `DATABASE_URL`, `NODE_TLS_REJECT_UNAUTHORIZED=0` or any
setting that turns verification off: the API refuses them. The Docker image sets `NODE_EXTRA_CA_CERTS` in
`infra/docker/backend.Dockerfile` itself, so the Docker route needs nothing here. This PM2 handling has not been run
on a real host yet; test it on staging first.

### GitHub variables for the public company details

`NEXT_PUBLIC_*` values are compiled into the website when CI runs `pnpm -r build`, so they must be set in
GitHub, not in SSM or `/etc/dkfinance/web.env` (those only apply at runtime and cannot change them). They are
public, so create them as **variables** (Settings -> Secrets and variables -> Actions -> Variables, or on the
`production` environment), never as secrets, and never put anything private in them. All are optional; an
unset variable leaves that field hidden on the site.

| Variable                             | Format                                     |
| ------------------------------------ | ------------------------------------------ |
| `NEXT_PUBLIC_LEGAL_ENTITY_NAME`      | Registered entity name, only if registered |
| `NEXT_PUBLIC_CONTACT_PERSON`         | Public contact person                      |
| `NEXT_PUBLIC_CONTACT_ADDRESS`        | Public address, up to 300 characters       |
| `NEXT_PUBLIC_CONTACT_PHONE`          | 10 digit Indian mobile or `1800` toll-free |
| `NEXT_PUBLIC_CONTACT_WHATSAPP`       | 10 digit Indian mobile                     |
| `NEXT_PUBLIC_CONTACT_EMAIL`          | Customer email                             |
| `NEXT_PUBLIC_BUSINESS_HOURS`         | Free text, up to 80 characters             |
| `NEXT_PUBLIC_GRIEVANCE_OFFICER_NAME` | Named Grievance Officer                    |
| `NEXT_PUBLIC_GRIEVANCE_EMAIL`        | Monitored grievance mailbox                |

After changing a variable, run the Deploy workflow again to rebuild and ship a new release. 7. After the first deploy: `node --env-file=/etc/dkfinance/api.env dist/database/cli.js seed` (no
`--samples`) and create staff users with `dist/database/create-staff.js`.

## Each release

Push a tag `v*` (or run the Deploy workflow). CI builds, packages a release, copies it to the host and runs
`infra/scripts/deploy.sh`: unpack, migrate, switch the `current` symlink, `pm2 startOrReload`, health check,
keep five releases.

Rollback: `ln -sfn /srv/dkfinance/releases/<previous> /srv/dkfinance/current && pm2 reload all`. If the bad
release ran a migration, `cli.js rollback` now refuses to run against anything except a local `*_dev`, `*_test` or
`*_e2e` database, so a production or staging migration is reverted by shipping a new forward migration (or restoring
the pre-release backup), not by a rollback command.

## Monitoring

- PM2 logs are JSON (pino); ship them with the CloudWatch agent and alarm on `level>=50`.
- Uptime check on `/api/v1/health` and `/`.
- RDS CPU, free storage and connection count alarms.
- Admin overview shows overdue grievances; check it daily.
