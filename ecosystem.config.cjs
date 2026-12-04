/**
 * PM2 process file for the EC2 host. Environment comes from /etc/dkfinance/*.env, written by
 * infra/scripts/fetch-env.sh from AWS SSM Parameter Store. Never commit secrets here.
 */
const fs = require('node:fs');
const root = process.env.DK_RELEASE ?? '/srv/dkfinance/current';

/**
 * Trusted CA for the database connection (DATABASE_SSL=true). Node reads NODE_EXTRA_CA_CERTS once, when the process
 * starts, so it must be part of the process environment here. It cannot come from /etc/dkfinance/api.env, which is
 * only loaded after Node has started. The file is the CA certificate (PEM) published by whoever runs the database; the
 * project does not ship one because the provider is not fixed. The variable is only set when the file exists, so a
 * host without it behaves exactly as before. See docs/deployment.md, "Database TLS and the CA file".
 */
const dbCaFile = process.env.DK_DB_CA_FILE ?? '/etc/dkfinance/db-ca.pem';
const dbCaEnv = fs.existsSync(dbCaFile) ? { NODE_EXTRA_CA_CERTS: dbCaFile } : {};

module.exports = {
  apps: [
    {
      name: 'dk-api',
      cwd: `${root}/apps/backend`,
      script: 'dist/server.js',
      node_args: '--env-file=/etc/dkfinance/api.env --enable-source-maps',
      instances: 2,
      exec_mode: 'cluster',
      max_memory_restart: '400M',
      kill_timeout: 12000,
      env: { NODE_ENV: 'production', PORT: 4000, ...dbCaEnv },
    },
    {
      name: 'dk-web',
      cwd: `${root}/apps/frontend/.next/standalone`,
      script: 'apps/frontend/server.js',
      node_args: '--env-file=/etc/dkfinance/web.env',
      instances: 1,
      max_memory_restart: '600M',
      env: { NODE_ENV: 'production', PORT: 3000, HOSTNAME: '127.0.0.1' },
    },
  ],
};
