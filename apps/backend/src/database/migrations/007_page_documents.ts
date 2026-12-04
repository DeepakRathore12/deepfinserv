import type { Knex } from 'knex';
import { buildAllDefaultPageDocuments, PAGE_CONTENT_PATHS } from '@dk/shared';

/** Structured draft/published page copy for the SEO portal CMS. */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('page_documents', (t) => {
    t.string('path', 200).primary();
    t.jsonb('draft').notNullable().defaultTo('{}');
    t.jsonb('published').notNullable().defaultTo('{}');
    t.timestamp('published_at', { useTz: true });
    t.uuid('updated_by').references('staff_users.id').onDelete('SET NULL');
    t.timestamps(true, true);
  });

  const defaults = buildAllDefaultPageDocuments();
  const rows = PAGE_CONTENT_PATHS.map((path) => {
    const doc = defaults[path]!;
    return {
      path,
      draft: doc,
      published: doc,
      published_at: knex.fn.now(),
    };
  });
  await knex('page_documents').insert(rows);

  // Sync page_seo meta columns from seeded documents so resolvePageMetadata stays consistent.
  for (const path of PAGE_CONTENT_PATHS) {
    const seo = defaults[path]!.seo;
    await knex('page_seo')
      .where({ path })
      .update({
        meta_title: seo.metaTitle ?? null,
        meta_description: seo.metaDescription ?? null,
        og_title: seo.ogTitle ?? null,
        og_description: seo.ogDescription ?? null,
        noindex: seo.noindex ?? false,
        updated_at: knex.fn.now(),
      });
  }
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('page_documents');
}
