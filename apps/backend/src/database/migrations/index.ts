import type { Knex } from 'knex';
import * as m001 from './001_core';
import * as m002 from './002_customers';
import * as m003 from './003_leads';
import * as m004 from './004_requests';
import * as m005 from './005_lender_logos';
import * as m006 from './006_seo_content';
import * as m007 from './007_page_documents';
import * as m008 from './008_seo_landings';

/**
 * Migrations are imported statically so the bundled server can run them without a migrations folder on disk.
 * Add new migrations to this list in order. Never edit one that has run in production.
 */
const list: Array<[string, Knex.Migration]> = [
  ['001_core', m001],
  ['002_customers', m002],
  ['003_leads', m003],
  ['004_requests', m004],
  ['005_lender_logos', m005],
  ['006_seo_content', m006],
  ['007_page_documents', m007],
  ['008_seo_landings', m008],
];

export const migrationSource: Knex.MigrationSource<Knex.Migration> = {
  getMigrations: async () => list.map(([, m]) => m),
  getMigrationName: (m) => list.find(([, x]) => x === m)![0],
  getMigration: async (m) => m,
};
