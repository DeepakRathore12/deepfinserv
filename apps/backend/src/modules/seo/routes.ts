import {
  buildDefaultPageDocument,
  isKnownPagePath,
  pageDocumentSchema,
  PAGE_CONTENT_PATHS,
  type PageDocument,
} from '@dk/shared';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../config/db';
import { requireSeoManager, requireStaff } from '../../middlewares/auth';
import { validate } from '../../middlewares/validate';
import { conflict, notFound } from '../../utils/errors';
import { audit } from '../admin/audit';
import { landingSummaryCounts, landingsRouter } from './landings';

function parseUuid(raw: unknown, label: string): string {
  const r = z.string().uuid().safeParse(raw);
  if (!r.success) throw notFound(label);
  return r.data;
}

function pgCode(err: unknown): string | undefined {
  return typeof err === 'object' && err && 'code' in err
    ? String((err as { code?: unknown }).code)
    : undefined;
}

const httpUrlOpt = z
  .string()
  .trim()
  .url()
  .max(500)
  .refine((u) => /^https?:\/\//i.test(u), 'Must be an http(s) URL')
  .nullable()
  .optional();

export const seoRouter = Router();
seoRouter.use(requireStaff);
seoRouter.use(requireSeoManager);
seoRouter.use((_req, res, next) => {
  res.set('cache-control', 'no-store');
  next();
});
seoRouter.use(landingsRouter);

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and hyphens')
  .min(3)
  .max(120);

const blogBodySchema = z.object({
  slug: slugSchema,
  title: z.string().trim().min(3).max(200),
  excerpt: z.string().trim().max(500).default(''),
  body: z.string().max(200_000).default(''),
  coverUrl: httpUrlOpt,
  metaTitle: z.string().trim().max(200).nullable().optional(),
  metaDescription: z.string().trim().max(320).nullable().optional(),
  ogImage: httpUrlOpt,
  status: z.enum(['draft', 'published']).optional(),
});

const pagePathSchema = z
  .string()
  .trim()
  .regex(/^\/[a-z0-9\-./]*$/, 'Path must start with /')
  .max(200);

const pageSeoSchema = z.object({
  path: pagePathSchema,
  metaTitle: z.string().trim().max(200).nullable().optional(),
  metaDescription: z.string().trim().max(320).nullable().optional(),
  ogTitle: z.string().trim().max(200).nullable().optional(),
  ogDescription: z.string().trim().max(320).nullable().optional(),
  noindex: z.boolean().optional(),
});

const mapBlog = (r: Record<string, unknown>) => ({
  id: r.id,
  slug: r.slug,
  title: r.title,
  excerpt: r.excerpt,
  body: r.body,
  coverUrl: r.cover_url,
  status: r.status,
  publishedAt: r.published_at,
  metaTitle: r.meta_title,
  metaDescription: r.meta_description,
  ogImage: r.og_image,
  authorStaffId: r.author_staff_id,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const mapPage = (r: Record<string, unknown>) => ({
  path: r.path,
  metaTitle: r.meta_title,
  metaDescription: r.meta_description,
  ogTitle: r.og_title,
  ogDescription: r.og_description,
  noindex: r.noindex,
  updatedAt: r.updated_at,
});

seoRouter.get('/summary', async (_req, res) => {
  const [published, draft, pages, landings] = await Promise.all([
    db('blog_posts').where({ status: 'published' }).count({ n: '*' }).first(),
    db('blog_posts').where({ status: 'draft' }).count({ n: '*' }).first(),
    db('page_seo').count({ n: '*' }).first(),
    landingSummaryCounts(),
  ]);
  res.json({
    blogsPublished: Number(published?.n ?? 0),
    blogsDraft: Number(draft?.n ?? 0),
    pageSeoCount: Number(pages?.n ?? 0),
    ...landings,
  });
});

seoRouter.get('/blogs', async (req, res) => {
  const status = z.enum(['draft', 'published', 'all']).catch('all').parse(req.query.status);
  const q = db('blog_posts')
    .orderByRaw(`case when status = 'published' then 0 else 1 end`)
    .orderBy('updated_at', 'desc');
  if (status !== 'all') q.where({ status });
  const rows = await q;
  res.json({ data: rows.map((r) => mapBlog(r as Record<string, unknown>)) });
});

seoRouter.get('/blogs/:id', async (req, res) => {
  const id = parseUuid(req.params.id, 'Blog post');
  const row = await db('blog_posts').where({ id }).first();
  if (!row) throw notFound('Blog post');
  res.json({ data: mapBlog(row as Record<string, unknown>) });
});

seoRouter.post('/blogs', validate(blogBodySchema), async (req, res) => {
  const b = req.body as z.infer<typeof blogBodySchema>;
  const status = b.status ?? 'draft';
  try {
    const [row] = await db('blog_posts')
      .insert({
        slug: b.slug,
        title: b.title,
        excerpt: b.excerpt,
        body: b.body,
        cover_url: b.coverUrl ?? null,
        meta_title: b.metaTitle ?? null,
        meta_description: b.metaDescription ?? null,
        og_image: b.ogImage ?? null,
        status,
        published_at: status === 'published' ? db.fn.now() : null,
        author_staff_id: res.locals.staff!.id,
      })
      .returning('*');
    await audit(res.locals.staff!.id, 'create', 'blog_post', row.id);
    res.status(201).json({ data: mapBlog(row as Record<string, unknown>) });
  } catch (err) {
    if (pgCode(err) === '23505') throw conflict('Blog slug already exists', { slug: 'Duplicate' });
    throw err;
  }
});

seoRouter.put('/blogs/:id', validate(blogBodySchema), async (req, res) => {
  const id = parseUuid(req.params.id, 'Blog post');
  const b = req.body as z.infer<typeof blogBodySchema>;
  const existing = await db('blog_posts').where({ id }).first();
  if (!existing) throw notFound('Blog post');
  const status = b.status ?? existing.status;
  const wasPublished = existing.status === 'published';
  const nowPublished = status === 'published';
  const patch: Record<string, unknown> = {
    slug: b.slug,
    title: b.title,
    excerpt: b.excerpt,
    body: b.body,
    cover_url: b.coverUrl ?? null,
    meta_title: b.metaTitle ?? null,
    meta_description: b.metaDescription ?? null,
    og_image: b.ogImage ?? null,
    status,
    updated_at: db.fn.now(),
  };
  if (nowPublished && !wasPublished) patch.published_at = db.fn.now();
  if (!nowPublished) patch.published_at = null;
  try {
    const n = await db('blog_posts').where({ id }).update(patch);
    if (!n) throw notFound('Blog post');
  } catch (err) {
    if (pgCode(err) === '23505') throw conflict('Blog slug already exists', { slug: 'Duplicate' });
    throw err;
  }
  const action =
    nowPublished && !wasPublished ? 'publish' : !nowPublished && wasPublished ? 'unpublish' : 'update';
  await audit(res.locals.staff!.id, action, 'blog_post', id);
  const row = await db('blog_posts').where({ id }).first();
  res.json({ data: mapBlog(row as Record<string, unknown>) });
});

seoRouter.delete('/blogs/:id', async (req, res) => {
  const id = parseUuid(req.params.id, 'Blog post');
  const n = await db('blog_posts').where({ id }).del();
  if (!n) throw notFound('Blog post');
  await audit(res.locals.staff!.id, 'delete', 'blog_post', id);
  res.status(204).end();
});

async function ensurePageDocuments() {
  const existing = new Set((await db('page_documents').select('path')).map((r: { path: string }) => r.path));
  const missing = PAGE_CONTENT_PATHS.filter((p) => !existing.has(p));
  if (!missing.length) return;
  await db.transaction(async (trx) => {
    await trx('page_documents')
      .insert(
        missing.map((path) => {
          const doc = buildDefaultPageDocument(path);
          return { path, draft: doc, published: doc, published_at: trx.fn.now() };
        }),
      )
      .onConflict('path')
      .ignore();
    await trx('page_seo')
      .insert(missing.map((path) => ({ path })))
      .onConflict('path')
      .ignore();
  });
}

function parseDoc(raw: unknown): PageDocument {
  return pageDocumentSchema.parse(raw ?? {});
}

function docsEqual(a: PageDocument, b: PageDocument) {
  return JSON.stringify(a) === JSON.stringify(b);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function syncPageSeo(path: string, seo: PageDocument['seo'], staffId: string, conn: any = db) {
  const patch = {
    meta_title: seo.metaTitle ?? null,
    meta_description: seo.metaDescription ?? null,
    og_title: seo.ogTitle ?? null,
    og_description: seo.ogDescription ?? null,
    noindex: seo.noindex ?? false,
    updated_by: staffId,
    updated_at: conn.fn.now(),
  };
  await conn('page_seo')
    .insert({ path, ...patch })
    .onConflict('path')
    .merge(patch);
}

seoRouter.get('/pages', async (_req, res) => {
  await ensurePageDocuments();
  const rows = await db('page_documents').orderBy('path');
  res.json({
    data: rows.map((r: Record<string, unknown>) => {
      const draft = parseDoc(r.draft);
      const published = parseDoc(r.published);
      return {
        path: r.path,
        metaTitle: published.seo.metaTitle ?? draft.seo.metaTitle ?? null,
        metaDescription: published.seo.metaDescription ?? draft.seo.metaDescription ?? null,
        h1: published.onPage.h1 || draft.onPage.h1 || '',
        dirty: !docsEqual(draft, published),
        publishedAt: r.published_at,
        updatedAt: r.updated_at,
      };
    }),
  });
});

seoRouter.get(
  '/pages/document',
  validate(z.object({ path: z.string().trim().min(1).max(200) }), 'query'),
  async (_req, res) => {
    const { path } = res.locals.query as { path: string };
    const normalized = path === '/' ? '/' : path.replace(/\/$/, '');
    if (!isKnownPagePath(normalized)) throw notFound('Page');
    await ensurePageDocuments();
    const row = await db('page_documents').where({ path: normalized }).first();
    if (!row) throw notFound('Page');
    const draft = parseDoc(row.draft);
    const published = parseDoc(row.published);
    res.json({
      data: {
        path: normalized,
        draft,
        published,
        dirty: !docsEqual(draft, published),
        publishedAt: row.published_at,
        updatedAt: row.updated_at,
      },
    });
  },
);

const documentSaveSchema = z.object({
  path: pagePathSchema,
  document: pageDocumentSchema,
});

seoRouter.put('/pages/document', validate(documentSaveSchema), async (req, res) => {
  const b = req.body as z.infer<typeof documentSaveSchema>;
  const path = b.path === '/' ? '/' : b.path.replace(/\/$/, '');
  if (!isKnownPagePath(path)) throw notFound('Page');
  await ensurePageDocuments();
  const n = await db('page_documents').where({ path }).update({
    draft: b.document,
    updated_by: res.locals.staff!.id,
    updated_at: db.fn.now(),
  });
  if (!n) throw notFound('Page');
  await audit(res.locals.staff!.id, 'update_draft', 'page_document', path);
  const row = await db('page_documents').where({ path }).first();
  const draft = parseDoc(row.draft);
  const published = parseDoc(row.published);
  res.json({
    data: {
      path,
      draft,
      published,
      dirty: !docsEqual(draft, published),
      publishedAt: row.published_at,
      updatedAt: row.updated_at,
    },
  });
});

seoRouter.post('/pages/publish', validate(z.object({ path: pagePathSchema })), async (req, res) => {
  const pathRaw = (req.body as { path: string }).path;
  const path = pathRaw === '/' ? '/' : pathRaw.replace(/\/$/, '');
  if (!isKnownPagePath(path)) throw notFound('Page');
  await ensurePageDocuments();
  const next = await db.transaction(async (trx) => {
    const row = await trx('page_documents').where({ path }).forUpdate().first();
    if (!row) throw notFound('Page');
    const draft = parseDoc(row.draft);
    await trx('page_documents').where({ path }).update({
      published: draft,
      published_at: trx.fn.now(),
      updated_by: res.locals.staff!.id,
      updated_at: trx.fn.now(),
    });
    await syncPageSeo(path, draft.seo, res.locals.staff!.id, trx);
    return trx('page_documents').where({ path }).first();
  });
  await audit(res.locals.staff!.id, 'publish_page', 'page_document', path);
  res.json({
    data: {
      path,
      draft: parseDoc(next.draft),
      published: parseDoc(next.published),
      dirty: false,
      publishedAt: next.published_at,
      updatedAt: next.updated_at,
    },
  });
});

seoRouter.post('/pages/revert', validate(z.object({ path: pagePathSchema })), async (req, res) => {
  const pathRaw = (req.body as { path: string }).path;
  const path = pathRaw === '/' ? '/' : pathRaw.replace(/\/$/, '');
  if (!isKnownPagePath(path)) throw notFound('Page');
  const row = await db('page_documents').where({ path }).first();
  if (!row) throw notFound('Page');
  const published = parseDoc(row.published);
  await db('page_documents')
    .where({ path })
    .update({ draft: published, updated_by: res.locals.staff!.id, updated_at: db.fn.now() });
  await audit(res.locals.staff!.id, 'revert_draft', 'page_document', path);
  const next = await db('page_documents').where({ path }).first();
  res.json({
    data: {
      path,
      draft: parseDoc(next.draft),
      published: parseDoc(next.published),
      dirty: false,
      publishedAt: next.published_at,
      updatedAt: next.updated_at,
    },
  });
});

/** Legacy meta-only upsert: writes into draft.seo and keeps page_seo in sync after publish fields. */
seoRouter.put('/pages', validate(pageSeoSchema), async (req, res) => {
  const b = req.body as z.infer<typeof pageSeoSchema>;
  const path = b.path === '/' ? '/' : b.path.replace(/\/$/, '');
  if (!isKnownPagePath(path)) throw notFound('Page');
  await ensurePageDocuments();
  const draft = await db.transaction(async (trx) => {
    const row = await trx('page_documents').where({ path }).forUpdate().first();
    if (!row) throw notFound('Page');
    const nextDraft = parseDoc(row.draft);
    nextDraft.seo = {
      ...nextDraft.seo,
      metaTitle: b.metaTitle ?? null,
      metaDescription: b.metaDescription ?? null,
      ogTitle: b.ogTitle ?? null,
      ogDescription: b.ogDescription ?? null,
      noindex: b.noindex ?? false,
    };
    await trx('page_documents')
      .where({ path })
      .update({ draft: nextDraft, updated_by: res.locals.staff!.id, updated_at: trx.fn.now() });
    await syncPageSeo(path, nextDraft.seo, res.locals.staff!.id, trx);
    return nextDraft;
  });
  await audit(res.locals.staff!.id, 'upsert', 'page_seo', path);
  res.json({
    data: mapPage({
      path,
      meta_title: draft.seo.metaTitle,
      meta_description: draft.seo.metaDescription,
      og_title: draft.seo.ogTitle,
      og_description: draft.seo.ogDescription,
      noindex: draft.seo.noindex,
      updated_at: new Date().toISOString(),
    }),
  });
});
