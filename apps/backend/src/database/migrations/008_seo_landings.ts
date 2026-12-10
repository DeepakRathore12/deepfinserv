import type { Knex } from 'knex';
import { DEFAULT_SEO_PRODUCTS, DEFAULT_SEO_STATES } from '@dk/shared';

/** Product × location landing pages for the SEO Manager portal. */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('seo_products', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.string('slug', 80).notNullable().unique();
    t.string('name', 120).notNullable();
    t.boolean('active').notNullable().defaultTo(true);
    t.timestamps(true, true);
  });

  await knex.schema.createTable('seo_locations', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.enum('type', ['state', 'city'], { useNative: true, enumName: 'seo_location_type' }).notNullable();
    t.uuid('parent_id').references('seo_locations.id').onDelete('CASCADE');
    t.string('name', 120).notNullable();
    t.string('slug', 80).notNullable();
    t.timestamps(true, true);
    t.unique(['type', 'parent_id', 'slug']);
    t.index(['type', 'parent_id']);
  });

  await knex.schema.createTable('seo_landing_pages', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('product_id').notNullable().references('seo_products.id').onDelete('RESTRICT');
    t.uuid('state_id').references('seo_locations.id').onDelete('SET NULL');
    t.uuid('city_id').references('seo_locations.id').onDelete('SET NULL');
    t.string('heading', 200).notNullable();
    t.string('path', 240).notNullable().unique();
    t.text('short_description').notNullable().defaultTo('');
    t.text('main_description').notNullable().defaultTo('');
    t.text('sub_description').notNullable().defaultTo('');
    t.string('featured_image', 500);
    t.string('featured_image_alt', 200);
    t.string('meta_title', 200);
    t.string('meta_description', 320);
    t.string('meta_keywords', 500);
    t.string('focus_keyword', 120);
    t.string('secondary_keywords', 500);
    t.string('canonical_url', 500);
    t.string('og_title', 200);
    t.string('og_description', 320);
    t.string('og_image', 500);
    t.boolean('robots_index').notNullable().defaultTo(true);
    t.boolean('robots_follow').notNullable().defaultTo(true);
    t.jsonb('schema_json');
    t.string('breadcrumb_label', 120);
    t.enum('status', ['draft', 'published', 'archived'], {
      useNative: true,
      enumName: 'seo_landing_status',
    })
      .notNullable()
      .defaultTo('draft');
    t.timestamp('published_at', { useTz: true });
    t.uuid('created_by').references('staff_users.id').onDelete('SET NULL');
    t.uuid('updated_by').references('staff_users.id').onDelete('SET NULL');
    t.timestamps(true, true);
    t.index(['status']);
    t.index(['product_id']);
    t.index(['updated_at']);
  });

  // Path is the public unique key. Product/state/city uniqueness is enforced in publish logic
  // so drafts/duplicates can exist without blocking editors.
  await knex.raw(`
    CREATE INDEX seo_landing_product_loc
      ON seo_landing_pages (product_id, state_id, city_id)
  `);

  await knex.schema.createTable('seo_landing_faqs', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('page_id').notNullable().references('seo_landing_pages.id').onDelete('CASCADE');
    t.string('question', 300).notNullable();
    t.text('answer').notNullable();
    t.integer('sort_order').notNullable().defaultTo(0);
    t.timestamps(true, true);
    t.index(['page_id', 'sort_order']);
  });

  await knex.schema.createTable('seo_landing_internal_links', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('page_id').notNullable().references('seo_landing_pages.id').onDelete('CASCADE');
    t.string('label', 120).notNullable();
    t.string('href', 500).notNullable();
    t.integer('sort_order').notNullable().defaultTo(0);
    t.timestamps(true, true);
    t.index(['page_id', 'sort_order']);
  });

  await knex.schema.createTable('seo_landing_revisions', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('page_id').notNullable().references('seo_landing_pages.id').onDelete('CASCADE');
    t.jsonb('snapshot').notNullable();
    t.uuid('created_by').references('staff_users.id').onDelete('SET NULL');
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['page_id', 'created_at']);
  });

  await knex('seo_products').insert(
    DEFAULT_SEO_PRODUCTS.map((p) => ({ slug: p.slug, name: p.name, active: true })),
  );

  for (const state of DEFAULT_SEO_STATES) {
    const [row] = await knex('seo_locations')
      .insert({ type: 'state', parent_id: null, name: state.name, slug: state.slug })
      .returning('id');
    const stateId = row.id as string;
    if (state.cities.length) {
      await knex('seo_locations').insert(
        state.cities.map((c) => ({
          type: 'city',
          parent_id: stateId,
          name: c.name,
          slug: c.slug,
        })),
      );
    }
  }
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('seo_landing_revisions');
  await knex.schema.dropTableIfExists('seo_landing_internal_links');
  await knex.schema.dropTableIfExists('seo_landing_faqs');
  await knex.schema.dropTableIfExists('seo_landing_pages');
  await knex.schema.dropTableIfExists('seo_locations');
  await knex.schema.dropTableIfExists('seo_products');
  await knex.raw('DROP TYPE IF EXISTS seo_landing_status');
  await knex.raw('DROP TYPE IF EXISTS seo_location_type');
}
