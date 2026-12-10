import type { Knex } from 'knex';
import { CALCULATOR_SLUGS, PRODUCT_SLUGS } from '@dk/shared';

/** Paths the SEO portal can edit. Keep in sync with the public sitemap. */
export const PAGE_SEO_PATHS = [
  '/',
  '/loans',
  ...PRODUCT_SLUGS.map((s) => `/loans/${s}`),
  ...CALCULATOR_SLUGS.map((s) => `/calculators/${s}`),
  '/contact',
  '/partner',
  '/grievance',
  '/lending-partners',
  '/about',
  '/privacy',
  '/terms',
  '/blog',
];

/** SEO manager role, blog posts, and per-page SEO overrides. */
export async function up(knex: Knex): Promise<void> {
  await knex.raw(`ALTER TYPE staff_role ADD VALUE IF NOT EXISTS 'seo_manager'`);

  await knex.schema.createTable('blog_posts', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.string('slug', 120).notNullable().unique();
    t.string('title', 200).notNullable();
    t.string('excerpt', 500).notNullable().defaultTo('');
    t.text('body').notNullable().defaultTo('');
    t.string('cover_url', 500);
    t.enu('status', ['draft', 'published'], {
      useNative: true,
      enumName: 'blog_status',
    })
      .notNullable()
      .defaultTo('draft');
    t.timestamp('published_at', { useTz: true });
    t.string('meta_title', 200);
    t.string('meta_description', 320);
    t.string('og_image', 500);
    t.uuid('author_staff_id').references('staff_users.id').onDelete('SET NULL');
    t.timestamps(true, true);
    t.index(['status', 'published_at']);
  });

  await knex.schema.createTable('page_seo', (t) => {
    t.string('path', 200).primary();
    t.string('meta_title', 200);
    t.string('meta_description', 320);
    t.string('og_title', 200);
    t.string('og_description', 320);
    t.boolean('noindex').notNullable().defaultTo(false);
    t.uuid('updated_by').references('staff_users.id').onDelete('SET NULL');
    t.timestamps(true, true);
  });

  await knex('page_seo').insert(PAGE_SEO_PATHS.map((path) => ({ path })));
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('page_seo');
  await knex.schema.dropTableIfExists('blog_posts');
  await knex.raw('DROP TYPE IF EXISTS blog_status');
  // Postgres cannot remove an enum value safely; leave seo_manager on staff_role.
}
