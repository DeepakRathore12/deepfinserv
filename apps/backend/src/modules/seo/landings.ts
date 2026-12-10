import {
  buildLandingPath,
  isReservedLandingRoot,
  landingBodyTooThin,
  landingBulkSchema,
  landingPageWriteSchema,
  landingStatusPatchSchema,
  seoLocationWriteSchema,
  seoProductWriteSchema,
  stripHtml,
  type LandingPageWrite,
} from '@dk/shared';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../config/db';
import { validate } from '../../middlewares/validate';
import { badRequest, conflict, notFound } from '../../utils/errors';
import { audit } from '../admin/audit';
import { sanitizeLandingHtml, scrubSchemaJson } from './sanitize-html';

export const landingsRouter = Router();

function paramId(req: { params: Record<string, string | string[] | undefined> }, key = 'id'): string {
  const v = req.params[key];
  const s = Array.isArray(v) ? v[0] : v;
  if (!s) throw badRequest(`Missing ${key}`);
  if (!z.string().uuid().safeParse(s).success) throw notFound('Record');
  return s;
}

function pgCode(err: unknown): string | undefined {
  return typeof err === 'object' && err && 'code' in err
    ? String((err as { code?: unknown }).code)
    : undefined;
}

const mapProduct = (r: Record<string, unknown>) => ({
  id: r.id,
  slug: r.slug,
  name: r.name,
  active: Boolean(r.active),
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const mapLocation = (r: Record<string, unknown>) => ({
  id: r.id,
  type: r.type,
  parentId: r.parent_id,
  name: r.name,
  slug: r.slug,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

function mapLanding(
  r: Record<string, unknown>,
  extras?: {
    faqs?: unknown[];
    internalLinks?: unknown[];
    productSlug?: string;
    productName?: string;
    stateName?: string | null;
    cityName?: string | null;
  },
) {
  return {
    id: r.id,
    productId: r.product_id,
    stateId: r.state_id,
    cityId: r.city_id,
    heading: r.heading,
    path: r.path,
    shortDescription: r.short_description,
    mainDescription: r.main_description,
    subDescription: r.sub_description,
    featuredImage: r.featured_image,
    featuredImageAlt: r.featured_image_alt,
    metaTitle: r.meta_title,
    metaDescription: r.meta_description,
    metaKeywords: r.meta_keywords,
    focusKeyword: r.focus_keyword,
    secondaryKeywords: r.secondary_keywords,
    canonicalUrl: r.canonical_url,
    ogTitle: r.og_title,
    ogDescription: r.og_description,
    ogImage: r.og_image,
    robotsIndex: Boolean(r.robots_index),
    robotsFollow: Boolean(r.robots_follow),
    schemaJson: r.schema_json ?? null,
    breadcrumbLabel: r.breadcrumb_label,
    status: r.status,
    publishedAt: r.published_at,
    createdBy: r.created_by,
    updatedBy: r.updated_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    productSlug: extras?.productSlug,
    productName: extras?.productName,
    stateName: extras?.stateName ?? null,
    cityName: extras?.cityName ?? null,
    faqs: extras?.faqs ?? [],
    internalLinks: extras?.internalLinks ?? [],
  };
}

async function loadFaqs(pageId: string) {
  const rows = await db('seo_landing_faqs').where({ page_id: pageId }).orderBy('sort_order');
  return rows.map((f: Record<string, unknown>) => ({
    id: f.id,
    question: f.question,
    answer: f.answer,
    sortOrder: f.sort_order,
  }));
}

async function loadLinks(pageId: string) {
  const rows = await db('seo_landing_internal_links').where({ page_id: pageId }).orderBy('sort_order');
  return rows.map((l: Record<string, unknown>) => ({
    id: l.id,
    label: l.label,
    href: l.href,
    sortOrder: l.sort_order,
  }));
}

async function getLandingRow(id: string) {
  const row = await db('seo_landing_pages as p')
    .leftJoin('seo_products as pr', 'pr.id', 'p.product_id')
    .leftJoin('seo_locations as st', 'st.id', 'p.state_id')
    .leftJoin('seo_locations as ct', 'ct.id', 'p.city_id')
    .where('p.id', id)
    .select(
      'p.*',
      'pr.slug as product_slug',
      'pr.name as product_name',
      'st.name as state_name',
      'ct.name as city_name',
    )
    .first();
  return row as Record<string, unknown> | undefined;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function replaceChildren(trx: any, pageId: string, body: LandingPageWrite) {
  await trx('seo_landing_faqs').where({ page_id: pageId }).del();
  await trx('seo_landing_internal_links').where({ page_id: pageId }).del();
  const faqs = body.faqs ?? [];
  if (faqs.length) {
    await trx('seo_landing_faqs').insert(
      faqs.map((f: { question: string; answer: string; sortOrder?: number }, i: number) => ({
        page_id: pageId,
        question: f.question,
        answer: sanitizeLandingHtml(f.answer),
        sort_order: f.sortOrder ?? i,
      })),
    );
  }
  const links = body.internalLinks ?? [];
  if (links.length) {
    await trx('seo_landing_internal_links').insert(
      links.map((l: { label: string; href: string; sortOrder?: number }, i: number) => ({
        page_id: pageId,
        label: l.label,
        href: l.href,
        sort_order: l.sortOrder ?? i,
      })),
    );
  }
}

async function resolvePath(body: LandingPageWrite): Promise<{
  path: string;
  productSlug: string;
}> {
  const product = await db('seo_products').where({ id: body.productId }).first();
  if (!product) throw notFound('Product');
  if (isReservedLandingRoot(product.slug as string)) {
    throw badRequest('This product slug conflicts with a reserved site path');
  }

  let stateSlug: string | null = null;
  let citySlug: string | null = null;
  if (body.stateId) {
    const st = await db('seo_locations').where({ id: body.stateId, type: 'state' }).first();
    if (!st) throw badRequest('Invalid state');
    stateSlug = st.slug as string;
  }
  if (body.cityId) {
    if (!body.stateId) throw badRequest('City requires a state');
    const ct = await db('seo_locations')
      .where({ id: body.cityId, type: 'city', parent_id: body.stateId })
      .first();
    if (!ct) throw badRequest('Invalid city for selected state');
    citySlug = ct.slug as string;
  }

  const expected = buildLandingPath(product.slug as string, stateSlug, citySlug);
  const path = (body.path || expected).replace(/^\/+|\/+$/g, '');
  if (path.split('/')[0] !== product.slug) {
    throw badRequest('Path must start with the product slug', { path: 'Must match product' });
  }
  return { path, productSlug: product.slug as string };
}

function rowFromBody(
  body: LandingPageWrite,
  path: string,
  staffId: string,
  existing?: Record<string, unknown>,
) {
  let schemaJson: Record<string, unknown> | null = null;
  try {
    schemaJson = scrubSchemaJson(body.schemaJson ?? null);
  } catch (e) {
    throw badRequest(e instanceof Error ? e.message : 'Invalid schema_json');
  }

  const status = body.status ?? 'draft';
  const publishing = status === 'published';

  return {
    product_id: body.productId,
    state_id: body.stateId ?? null,
    city_id: body.cityId ?? null,
    heading: body.heading,
    path,
    short_description: sanitizeLandingHtml(body.shortDescription ?? ''),
    main_description: sanitizeLandingHtml(body.mainDescription ?? ''),
    sub_description: sanitizeLandingHtml(body.subDescription ?? ''),
    featured_image: body.featuredImage ?? null,
    featured_image_alt: body.featuredImageAlt ?? null,
    meta_title: body.metaTitle ?? null,
    meta_description: body.metaDescription ?? null,
    meta_keywords: body.metaKeywords ?? null,
    focus_keyword: body.focusKeyword ?? null,
    secondary_keywords: body.secondaryKeywords ?? null,
    canonical_url: body.canonicalUrl ?? null,
    og_title: body.ogTitle ?? null,
    og_description: body.ogDescription ?? null,
    og_image: body.ogImage ?? null,
    robots_index: body.robotsIndex ?? true,
    robots_follow: body.robotsFollow ?? true,
    schema_json: schemaJson,
    breadcrumb_label: body.breadcrumbLabel ?? null,
    status,
    published_at: publishing
      ? existing?.published_at || db.fn.now()
      : status === 'draft'
        ? null
        : (existing?.published_at ?? null),
    updated_by: staffId,
  };
}

async function assertPublishable(body: LandingPageWrite, path: string, excludeId?: string) {
  if (!body.heading?.trim()) throw badRequest('Heading is required to publish');
  if (!body.metaTitle?.trim()) throw badRequest('Meta title is required to publish');
  if (!body.metaDescription?.trim()) throw badRequest('Meta description is required to publish');

  const hasLocation = Boolean(body.stateId || body.cityId);
  if (landingBodyTooThin(body.mainDescription ?? '', hasLocation)) {
    throw badRequest(
      'Location pages need unique main content (at least ~280 characters of text) before publishing',
      { mainDescription: 'Too thin / doorway risk' },
    );
  }

  if (hasLocation) {
    const productOnly = await db('seo_landing_pages')
      .where({ product_id: body.productId })
      .whereNull('state_id')
      .whereNull('city_id')
      .first();
    if (productOnly) {
      const template = stripHtml(String(productOnly.main_description ?? ''));
      const mine = stripHtml(body.mainDescription ?? '');
      if (template && mine && template === mine) {
        throw badRequest(
          'Main description matches the product-level page. Add location-specific copy before publishing.',
          { mainDescription: 'Not unique vs product template' },
        );
      }
    }
  }

  const dup = await db('seo_landing_pages')
    .where({ path })
    .modify((q) => {
      if (excludeId) q.andWhereNot({ id: excludeId });
    })
    .first();
  if (dup) throw conflict('A page with this path already exists', { path: 'Duplicate' });

  const locDup = await db('seo_landing_pages')
    .where({
      product_id: body.productId,
      status: 'published',
    })
    .modify((q) => {
      if (body.stateId) q.andWhere({ state_id: body.stateId });
      else q.whereNull('state_id');
      if (body.cityId) q.andWhere({ city_id: body.cityId });
      else q.whereNull('city_id');
      if (excludeId) q.andWhereNot({ id: excludeId });
    })
    .first();
  if (locDup) {
    throw conflict('Another published page already covers this product and location');
  }
}

async function fullLanding(id: string) {
  const row = await getLandingRow(id);
  if (!row) throw notFound('Landing page');
  const [faqs, internalLinks] = await Promise.all([loadFaqs(id), loadLinks(id)]);
  return mapLanding(row, {
    faqs,
    internalLinks,
    productSlug: row.product_slug as string,
    productName: row.product_name as string,
    stateName: (row.state_name as string) ?? null,
    cityName: (row.city_name as string) ?? null,
  });
}

// —— Summary extension helpers used by /summary ——
export async function landingSummaryCounts() {
  const [total, published, draft, archived, products, locations, recent] = await Promise.all([
    db('seo_landing_pages').count({ n: '*' }).first(),
    db('seo_landing_pages').where({ status: 'published' }).count({ n: '*' }).first(),
    db('seo_landing_pages').where({ status: 'draft' }).count({ n: '*' }).first(),
    db('seo_landing_pages').where({ status: 'archived' }).count({ n: '*' }).first(),
    db('seo_products').where({ active: true }).count({ n: '*' }).first(),
    db('seo_locations').count({ n: '*' }).first(),
    db('seo_landing_pages as p')
      .leftJoin('seo_products as pr', 'pr.id', 'p.product_id')
      .orderBy('p.updated_at', 'desc')
      .limit(8)
      .select('p.id', 'p.heading', 'p.path', 'p.status', 'p.updated_at', 'pr.name as product_name'),
  ]);
  return {
    landingsTotal: Number(total?.n ?? 0),
    landingsPublished: Number(published?.n ?? 0),
    landingsDraft: Number(draft?.n ?? 0),
    landingsArchived: Number(archived?.n ?? 0),
    landingsPending: Number(draft?.n ?? 0),
    productsActive: Number(products?.n ?? 0),
    locationsTotal: Number(locations?.n ?? 0),
    indexedPages: null as number | null,
    indexedNote: 'Not connected — Google Search Console integration required',
    recentlyUpdated: recent.map((r: Record<string, unknown>) => ({
      id: r.id,
      heading: r.heading,
      path: r.path,
      status: r.status,
      productName: r.product_name,
      updatedAt: r.updated_at,
    })),
  };
}

// —— Products ——
landingsRouter.get('/products', async (_req, res) => {
  const rows = await db('seo_products').orderBy('name');
  res.json({ data: rows.map(mapProduct) });
});

landingsRouter.post('/products', validate(seoProductWriteSchema), async (req, res) => {
  const b = req.body as z.infer<typeof seoProductWriteSchema>;
  if (isReservedLandingRoot(b.slug)) throw badRequest('Slug is reserved by the site');
  try {
    const [row] = await db('seo_products')
      .insert({ slug: b.slug, name: b.name, active: b.active ?? true })
      .returning('*');
    await audit(res.locals.staff!.id, 'create', 'seo_product', row.id);
    res.status(201).json({ data: mapProduct(row) });
  } catch (err) {
    if (pgCode(err) === '23505') throw conflict('Product slug already exists', { slug: 'Duplicate' });
    throw err;
  }
});

landingsRouter.put('/products/:id', validate(seoProductWriteSchema), async (req, res) => {
  const id = paramId(req);
  const b = req.body as z.infer<typeof seoProductWriteSchema>;
  if (isReservedLandingRoot(b.slug)) throw badRequest('Slug is reserved by the site');
  try {
    const n = await db('seo_products')
      .where({ id })
      .update({ slug: b.slug, name: b.name, active: b.active ?? true, updated_at: db.fn.now() });
    if (!n) throw notFound('Product');
    await audit(res.locals.staff!.id, 'update', 'seo_product', id);
    const row = await db('seo_products').where({ id }).first();
    res.json({ data: mapProduct(row) });
  } catch (err) {
    if (pgCode(err) === '23505') throw conflict('Product slug already exists', { slug: 'Duplicate' });
    throw err;
  }
});

landingsRouter.delete('/products/:id', async (req, res) => {
  const used = await db('seo_landing_pages')
    .where({ product_id: paramId(req) })
    .first();
  if (used) throw conflict('Product has landing pages; archive or reassign them first');
  const n = await db('seo_products')
    .where({ id: paramId(req) })
    .del();
  if (!n) throw notFound('Product');
  await audit(res.locals.staff!.id, 'delete', 'seo_product', paramId(req));
  res.status(204).end();
});

// —— Locations ——
landingsRouter.get('/locations/states', async (_req, res) => {
  const rows = await db('seo_locations').where({ type: 'state' }).orderBy('name');
  res.json({ data: rows.map(mapLocation) });
});

landingsRouter.get('/locations/cities/:stateId', async (req, res) => {
  const state = await db('seo_locations')
    .where({ id: paramId(req, 'stateId'), type: 'state' })
    .first();
  if (!state) throw notFound('State');
  const rows = await db('seo_locations')
    .where({ type: 'city', parent_id: paramId(req, 'stateId') })
    .orderBy('name');
  res.json({ data: rows.map(mapLocation) });
});

landingsRouter.post('/locations', validate(seoLocationWriteSchema), async (req, res) => {
  const b = req.body as z.infer<typeof seoLocationWriteSchema>;
  if (b.type === 'city' && !b.parentId) throw badRequest('City requires parentId (state)');
  if (b.type === 'state' && b.parentId) throw badRequest('State cannot have a parent');
  if (b.type === 'city') {
    const st = await db('seo_locations').where({ id: b.parentId!, type: 'state' }).first();
    if (!st) throw badRequest('Invalid parent state');
  }
  try {
    const [row] = await db('seo_locations')
      .insert({
        type: b.type,
        parent_id: b.type === 'city' ? b.parentId : null,
        name: b.name,
        slug: b.slug,
      })
      .returning('*');
    await audit(res.locals.staff!.id, 'create', 'seo_location', row.id);
    res.status(201).json({ data: mapLocation(row) });
  } catch (err) {
    if (pgCode(err) === '23505') throw conflict('Location slug already exists under this parent');
    throw err;
  }
});

landingsRouter.put('/locations/:id', validate(seoLocationWriteSchema), async (req, res) => {
  const id = paramId(req);
  const b = req.body as z.infer<typeof seoLocationWriteSchema>;
  try {
    const n = await db('seo_locations').where({ id }).update({
      name: b.name,
      slug: b.slug,
      updated_at: db.fn.now(),
    });
    if (!n) throw notFound('Location');
    await audit(res.locals.staff!.id, 'update', 'seo_location', id);
    const row = await db('seo_locations').where({ id }).first();
    res.json({ data: mapLocation(row) });
  } catch (err) {
    if (pgCode(err) === '23505') throw conflict('Location slug already exists under this parent');
    throw err;
  }
});

const landingsListQuery = z.object({
  productId: z.string().uuid().optional(),
  stateId: z.string().uuid().optional(),
  cityId: z.string().uuid().optional(),
  status: z.enum(['draft', 'published', 'archived', 'all']).optional().default('all'),
  search: z.string().trim().max(200).optional(),
  page: z.coerce.number().int().min(1).max(10_000).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(20),
  sort: z.enum(['updated_at', 'heading', 'path', 'status']).optional().default('updated_at'),
  order: z.enum(['asc', 'desc']).optional().default('desc'),
});

// —— Landings list / CRUD ——
landingsRouter.get('/landings', validate(landingsListQuery, 'query'), async (_req, res) => {
  const q = res.locals.query as z.infer<typeof landingsListQuery>;

  const base = db('seo_landing_pages as p')
    .leftJoin('seo_products as pr', 'pr.id', 'p.product_id')
    .leftJoin('seo_locations as st', 'st.id', 'p.state_id')
    .leftJoin('seo_locations as ct', 'ct.id', 'p.city_id')
    .modify((qb) => {
      if (q.productId) qb.where('p.product_id', q.productId);
      if (q.stateId) qb.where('p.state_id', q.stateId);
      if (q.cityId) qb.where('p.city_id', q.cityId);
      if (q.status !== 'all') qb.where('p.status', q.status);
      if (q.search) {
        const s = `%${q.search}%`;
        qb.andWhere((w) => {
          w.whereILike('p.heading', s).orWhereILike('p.path', s).orWhereILike('p.meta_title', s);
        });
      }
    });

  const countRow = await base.clone().count({ n: 'p.id' }).first();
  const total = Number(countRow?.n ?? 0);
  const rows = await base
    .clone()
    .orderBy(`p.${q.sort}`, q.order)
    .limit(q.pageSize)
    .offset((q.page - 1) * q.pageSize)
    .select(
      'p.*',
      'pr.slug as product_slug',
      'pr.name as product_name',
      'st.name as state_name',
      'st.slug as state_slug',
      'ct.name as city_name',
      'ct.slug as city_slug',
    );

  res.json({
    data: rows.map((r: Record<string, unknown>) =>
      mapLanding(r, {
        productSlug: r.product_slug as string,
        productName: r.product_name as string,
        stateName: (r.state_name as string) ?? null,
        cityName: (r.city_name as string) ?? null,
      }),
    ),
    page: q.page,
    pageSize: q.pageSize,
    total,
  });
});

landingsRouter.post('/landings/bulk', validate(landingBulkSchema), async (req, res) => {
  const { ids, action } = req.body as z.infer<typeof landingBulkSchema>;
  const staffId = res.locals.staff!.id;
  if (action === 'delete') {
    await db('seo_landing_pages').whereIn('id', ids).del();
    await audit(staffId, 'bulk_delete_landing', 'seo_landing_page', null, { ids });
    res.json({ data: { ok: true, count: ids.length } });
    return;
  }
  const status = action === 'publish' ? 'published' : action === 'unpublish' ? 'draft' : 'archived';
  if (action === 'publish') {
    for (const id of ids) {
      const existing = await db('seo_landing_pages').where({ id }).first();
      if (!existing) continue;
      await assertPublishable(
        {
          productId: existing.product_id,
          stateId: existing.state_id,
          cityId: existing.city_id,
          heading: existing.heading,
          path: existing.path,
          shortDescription: existing.short_description,
          mainDescription: existing.main_description,
          subDescription: existing.sub_description,
          metaTitle: existing.meta_title,
          metaDescription: existing.meta_description,
          status: 'published',
          faqs: [],
          internalLinks: [],
          robotsIndex: true,
          robotsFollow: true,
        } as LandingPageWrite,
        existing.path as string,
        id,
      );
    }
  }
  await db.transaction(async (trx) => {
    await trx('seo_landing_pages')
      .whereIn('id', ids)
      .update({
        status,
        published_at: action === 'publish' ? trx.fn.now() : trx.raw('published_at'),
        updated_by: staffId,
        updated_at: trx.fn.now(),
      });
  });
  await audit(staffId, `bulk_${action}_landing`, 'seo_landing_page', null, { ids });
  res.json({ data: { ok: true, count: ids.length } });
});

landingsRouter.get('/landings/:id', async (req, res) => {
  res.json({ data: await fullLanding(paramId(req)) });
});

landingsRouter.post('/landings', validate(landingPageWriteSchema), async (req, res) => {
  const body = req.body as LandingPageWrite;
  const staffId = res.locals.staff!.id;
  const { path } = await resolvePath(body);
  if (body.status === 'published') await assertPublishable(body, path);

  const insert = {
    ...rowFromBody(body, path, staffId),
    created_by: staffId,
  };

  try {
    const id = await db.transaction(async (trx) => {
      const [row] = await trx('seo_landing_pages').insert(insert).returning('*');
      await replaceChildren(trx, row.id, body);
      if (body.status === 'published') {
        await trx('seo_landing_revisions').insert({
          page_id: row.id,
          snapshot: JSON.stringify(await snapshotOf(row.id, trx)),
          created_by: staffId,
        });
      }
      return row.id as string;
    });
    await audit(staffId, 'create_landing', 'seo_landing_page', id);
    res.status(201).json({ data: await fullLanding(id) });
  } catch (e) {
    if (e instanceof Error && 'status' in e) throw e;
    if (pgCode(e) === '23505') {
      throw conflict('Could not create page — path or product/location combination already exists');
    }
    throw e;
  }
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function snapshotOf(pageId: string, trx: any = db) {
  const page = await trx('seo_landing_pages').where({ id: pageId }).first();
  const faqs = await trx('seo_landing_faqs').where({ page_id: pageId }).orderBy('sort_order');
  const links = await trx('seo_landing_internal_links').where({ page_id: pageId }).orderBy('sort_order');
  return { page, faqs, links };
}

landingsRouter.put('/landings/:id', validate(landingPageWriteSchema), async (req, res) => {
  const body = req.body as LandingPageWrite;
  const staffId = res.locals.staff!.id;
  const existing = await db('seo_landing_pages')
    .where({ id: paramId(req) })
    .first();
  if (!existing) throw notFound('Landing page');
  const { path } = await resolvePath(body);
  if (body.status === 'published') await assertPublishable(body, path, paramId(req));

  const patch = rowFromBody(body, path, staffId, existing);
  try {
    await db.transaction(async (trx) => {
      const n = await trx('seo_landing_pages')
        .where({ id: paramId(req) })
        .update({ ...patch, updated_at: db.fn.now() });
      if (!n) throw notFound('Landing page');
      await replaceChildren(trx, paramId(req), body);
      if (body.status === 'published') {
        await trx('seo_landing_revisions').insert({
          page_id: paramId(req),
          snapshot: JSON.stringify(await snapshotOf(paramId(req), trx)),
          created_by: staffId,
        });
      }
    });
  } catch (e) {
    if (e instanceof Error && 'status' in e) throw e;
    if (pgCode(e) === '23505') {
      throw conflict('Could not update page — path or location combination already exists');
    }
    throw e;
  }
  await audit(staffId, 'update_landing', 'seo_landing_page', paramId(req));
  res.json({ data: await fullLanding(paramId(req)) });
});

landingsRouter.patch('/landings/:id/status', validate(landingStatusPatchSchema), async (req, res) => {
  const id = paramId(req);
  const { status } = req.body as z.infer<typeof landingStatusPatchSchema>;
  const staffId = res.locals.staff!.id;
  const existing = await db('seo_landing_pages').where({ id }).first();
  if (!existing) throw notFound('Landing page');

  if (status === 'published') {
    await assertPublishable(
      {
        productId: existing.product_id,
        stateId: existing.state_id,
        cityId: existing.city_id,
        heading: existing.heading,
        path: existing.path,
        shortDescription: existing.short_description,
        mainDescription: existing.main_description,
        subDescription: existing.sub_description,
        metaTitle: existing.meta_title,
        metaDescription: existing.meta_description,
        status: 'published',
        faqs: [],
        internalLinks: [],
        robotsIndex: existing.robots_index,
        robotsFollow: existing.robots_follow,
      } as LandingPageWrite,
      existing.path as string,
      id,
    );
  }

  await db.transaction(async (trx) => {
    await trx('seo_landing_pages')
      .where({ id })
      .update({
        status,
        published_at: status === 'published' ? existing.published_at || trx.fn.now() : existing.published_at,
        updated_by: staffId,
        updated_at: trx.fn.now(),
      });

    if (status === 'published') {
      await trx('seo_landing_revisions').insert({
        page_id: id,
        snapshot: JSON.stringify(await snapshotOf(id, trx)),
        created_by: staffId,
      });
    }
  });

  if (status === 'published') {
    await audit(staffId, 'publish_landing', 'seo_landing_page', id);
  } else if (status === 'draft') {
    await audit(staffId, 'unpublish_landing', 'seo_landing_page', id);
  } else {
    await audit(staffId, 'archive_landing', 'seo_landing_page', id);
  }
  res.json({ data: await fullLanding(id) });
});

landingsRouter.post('/landings/:id/duplicate', async (req, res) => {
  const id = paramId(req);
  const staffId = res.locals.staff!.id;
  const src = await fullLanding(id);
  let path = `${src.path}-copy`;
  let n = 1;
  while (await db('seo_landing_pages').where({ path }).first()) {
    n += 1;
    path = `${src.path}-copy-${n}`;
  }
  const createdId = await db.transaction(async (trx) => {
    const [row] = await trx('seo_landing_pages')
      .insert({
        product_id: src.productId,
        state_id: null,
        city_id: null,
        heading: `${src.heading} (copy)`,
        path,
        short_description: src.shortDescription,
        main_description: src.mainDescription,
        sub_description: src.subDescription,
        featured_image: src.featuredImage,
        featured_image_alt: src.featuredImageAlt,
        meta_title: src.metaTitle,
        meta_description: src.metaDescription,
        meta_keywords: src.metaKeywords,
        focus_keyword: src.focusKeyword,
        secondary_keywords: src.secondaryKeywords,
        canonical_url: null,
        og_title: src.ogTitle,
        og_description: src.ogDescription,
        og_image: src.ogImage,
        robots_index: src.robotsIndex,
        robots_follow: src.robotsFollow,
        schema_json: src.schemaJson,
        breadcrumb_label: src.breadcrumbLabel,
        status: 'draft',
        published_at: null,
        created_by: staffId,
        updated_by: staffId,
      })
      .returning('*');

    const faqRows = src.faqs as { question: string; answer: string; sortOrder?: number }[];
    if (faqRows.length) {
      await trx('seo_landing_faqs').insert(
        faqRows.map((f, i) => ({
          page_id: row.id,
          question: f.question,
          answer: f.answer,
          sort_order: f.sortOrder ?? i,
        })),
      );
    }
    const linkRows = src.internalLinks as { label: string; href: string; sortOrder?: number }[];
    if (linkRows.length) {
      await trx('seo_landing_internal_links').insert(
        linkRows.map((l, i) => ({
          page_id: row.id,
          label: l.label,
          href: l.href,
          sort_order: l.sortOrder ?? i,
        })),
      );
    }
    return row.id as string;
  });
  await audit(staffId, 'duplicate_landing', 'seo_landing_page', createdId, { from: id });
  res.status(201).json({ data: await fullLanding(createdId) });
});

landingsRouter.delete('/landings/:id', async (req, res) => {
  const n = await db('seo_landing_pages')
    .where({ id: paramId(req) })
    .del();
  if (!n) throw notFound('Landing page');
  await audit(res.locals.staff!.id, 'delete_landing', 'seo_landing_page', paramId(req));
  res.status(204).end();
});
