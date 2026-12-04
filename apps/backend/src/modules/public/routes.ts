import {
  callbackSchema,
  createApplicationSchema,
  createLeadSchema,
  creditScoreRequestSchema,
  grievanceSchema,
  offerSortSchema,
  otpSendSchema,
  otpVerifySchema,
  partnerSchema,
  PRODUCT_LIST,
  type CallbackInput,
  type CreateLeadInput,
  type GrievanceInput,
  type PartnerInput,
} from '@dk/shared';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { db } from '../../config/db';
import { env } from '../../config/env';
import { LEAD_TOKEN_TTL, requireLeadToken } from '../../middlewares/auth';
import { formLimiter, otpLimiter } from '../../middlewares/rate-limit';
import { validate } from '../../middlewares/validate';
import { encrypt, lookupHash, reference, signToken } from '../../utils/crypto';
import { AppError, notFound } from '../../utils/errors';
import { recordConsent, upsertCustomer } from '../customers.service';
import { logoPath } from '../lender-logos';
import { offersForLead } from '../offers.service';
import { consumeVerification, sendOtp, verifyOtp } from '../otp.service';

export const publicRouter = Router();
const ip = (req: Request) => req.ip ?? '0.0.0.0';

/** Starting APR per product from live rate cards. Products without cards are omitted; the site falls back to indicative copy. */
publicRouter.get('/products', async (_req, res) => {
  const q = db('rate_cards as r')
    .join('lenders as l', 'l.id', 'r.lender_id')
    .where({ 'r.active': true, 'l.active': true })
    .andWhere('r.effective_from', '<=', db.raw('current_date'))
    .andWhere((w) => w.whereNull('r.effective_to').orWhere('r.effective_to', '>=', db.raw('current_date')))
    .groupBy('r.product_slug')
    .select('r.product_slug as slug', db.raw('min(r.apr_min)::float as "aprFrom"'));
  if (env.NODE_ENV === 'production') q.andWhere('l.is_sample', false);
  const rows = (await q) as { slug: string; aprFrom: number }[];
  const order = PRODUCT_LIST.map((p) => p.slug as string);
  rows.sort((a, b) => order.indexOf(a.slug) - order.indexOf(b.slug));
  res.set('cache-control', 'public, max-age=60').json({ data: rows });
});

/** Lending partners, as required on the site by the RBI Digital Lending Directions. */
publicRouter.get('/lenders', async (_req, res) => {
  const q = db('lenders')
    .where({ active: true })
    .orderBy('name')
    .select(
      'id',
      'name',
      'lender_type',
      'regulator',
      'website',
      'grievance_contact',
      'logo_updated_at',
      'show_on_home',
      'display_order',
    );
  if (env.NODE_ENV === 'production') q.andWhere({ is_sample: false });
  const rows = (await q) as Record<string, unknown>[];
  res.set('cache-control', 'public, max-age=300').json({
    data: rows.map((r) => ({
      id: r.id,
      name: r.name,
      lenderType: r.lender_type,
      regulator: r.regulator,
      website: r.website,
      grievanceContact: r.grievance_contact,
      logoPath: logoPath(r.id as string, r.logo_updated_at as Date | null),
      showOnHome: r.show_on_home,
      displayOrder: r.display_order,
    })),
  });
});

publicRouter.get('/lenders/:id/logo', async (req, res) => {
  const id = z.string().uuid().safeParse(req.params.id);
  if (!id.success) throw notFound('Logo');
  const q = db('lenders')
    .where({ id: id.data, active: true })
    .whereNotNull('logo')
    .first('logo', 'logo_mime');
  if (env.NODE_ENV === 'production') q.andWhere({ is_sample: false });
  const row = (await q) as { logo: Buffer; logo_mime: string } | undefined;
  if (!row) throw notFound('Logo');
  res
    .set('content-type', row.logo_mime)
    .set('cache-control', 'public, max-age=31536000, immutable')
    .set('cross-origin-resource-policy', 'cross-origin')
    .send(row.logo);
});

publicRouter.post('/otp/send', otpLimiter, validate(otpSendSchema), async (req, res) => {
  const { mobile, purpose } = req.body as z.infer<typeof otpSendSchema>;
  const r = await sendOtp(mobile, purpose, ip(req));
  res.status(201).json({
    challengeId: r.challengeId,
    resendAfter: r.resendAfter,
    ...(r.devCode ? { devCode: r.devCode } : {}),
  });
});

publicRouter.post('/otp/verify', otpLimiter, validate(otpVerifySchema), async (req, res) => {
  const { challengeId, code } = req.body as z.infer<typeof otpVerifySchema>;
  res.json(await verifyOtp(challengeId, code));
});

publicRouter.post('/leads', formLimiter, validate(createLeadSchema), async (req, res) => {
  const b = req.body as CreateLeadInput;
  const product = PRODUCT_LIST.find((p) => p.slug === b.product)!;
  if (
    product.kind === 'loan' &&
    (b.tenureMonths < product.tenure.min || b.tenureMonths > product.tenure.max)
  ) {
    throw new AppError(422, 'validation_failed', 'Please check the highlighted fields', {
      tenureMonths: 'Choose a tenure from the list',
    });
  }
  if (product.kind === 'card' && b.tenureMonths !== 0) {
    throw new AppError(422, 'validation_failed', 'Please check the highlighted fields', {
      tenureMonths: 'Credit cards do not use a loan tenure',
    });
  }
  const leadId = await db.transaction(async (trx) => {
    const { mobile, mobileHash } = await consumeVerification(b.verificationToken, 'apply', trx);
    const customerId = await upsertCustomer(trx, mobile, mobileHash);
    await recordConsent(trx, {
      customerId,
      mobileHash,
      purpose: 'contact',
      source: 'apply',
      ip: ip(req),
      userAgent: req.get('user-agent'),
    });

    const existing = await trx('leads')
      .where({ customer_id: customerId, product_slug: b.product, status: 'new' })
      .andWhere('created_at', '>', trx.raw("now() - interval '30 minutes'"))
      .orderBy('created_at', 'desc')
      .forUpdate()
      .first();

    if (existing) {
      await trx('leads')
        .where({ id: existing.id })
        .update({
          amount: b.amount,
          tenure_months: b.tenureMonths,
          employment: b.employment,
          monthly_income: b.monthlyIncome,
          utm: b.utm ? JSON.stringify(b.utm) : existing.utm,
          updated_at: trx.fn.now(),
        });
      const hasApplication = await trx('applications').where({ lead_id: existing.id }).first('id');
      if (!hasApplication) {
        await trx('offer_snapshots').where({ lead_id: existing.id }).del();
      }
      return existing.id;
    }

    const [row] = await trx('leads')
      .insert({
        customer_id: customerId,
        product_slug: b.product,
        amount: b.amount,
        tenure_months: b.tenureMonths,
        employment: b.employment,
        monthly_income: b.monthlyIncome,
        utm: b.utm ? JSON.stringify(b.utm) : null,
      })
      .returning('id');
    return (row as { id: string }).id;
  });
  res.status(201).json({ leadId, leadToken: signToken({ t: 'lead', lid: leadId }, LEAD_TOKEN_TTL) });
});

publicRouter.get(
  '/leads/:id/offers',
  requireLeadToken,
  validate(z.object({ sort: offerSortSchema.default('apr') }), 'query'),
  async (req, res) => {
    const { sort } = res.locals.query as { sort: z.infer<typeof offerSortSchema> };
    const r = await offersForLead(req.params.id as string, sort);
    if (!r) throw notFound('Application');
    res.set('cache-control', 'no-store').json(r);
  },
);

publicRouter.post(
  '/applications',
  formLimiter,
  requireLeadToken,
  validate(createApplicationSchema),
  async (req, res) => {
    const b = req.body as z.infer<typeof createApplicationSchema>;
    const leadId = res.locals.leadId!;
    const referenceNo = await db.transaction(async (trx) => {
      const lead = await trx('leads').where({ id: leadId }).forUpdate().first('customer_id');
      if (!lead) throw notFound('Application');
      const offer = await trx('offer_snapshots').where({ id: b.offerId, lead_id: leadId }).first('id');
      if (!offer)
        throw new AppError(422, 'offer_invalid', 'That offer is no longer available. Please choose again.');
      const existing = await trx('applications').where({ lead_id: leadId }).first('reference_no');
      if (existing) return existing.reference_no as string;
      const customer = await trx('customers').where({ id: lead.customer_id }).first('mobile_hash');
      await recordConsent(trx, {
        customerId: lead.customer_id,
        mobileHash: customer.mobile_hash,
        purpose: 'bureau',
        source: 'apply',
        ip: ip(req),
        userAgent: req.get('user-agent'),
      });
      const ref = reference('DK');
      await trx('applications').insert({
        reference_no: ref,
        lead_id: leadId,
        offer_id: b.offerId,
        full_name_enc: encrypt(b.fullName),
        dob_enc: encrypt(b.dob),
        pan_enc: encrypt(b.pan),
        pan_hash: lookupHash(b.pan),
        email_enc: encrypt(b.email),
        employer: b.employer,
        pincode: b.pincode,
        city: b.city,
      });
      await trx('leads').where({ id: leadId }).update({ updated_at: trx.fn.now() });
      return ref;
    });
    res.status(201).json({ referenceNo });
  },
);

/**
 * Credit score. No bureau contract exists yet (BUREAU_PROVIDER=none), so every request is booked for an
 * advisor, who pulls the report with the person's consent and calls back. No score is ever invented.
 */
publicRouter.post(
  '/credit-score/requests',
  formLimiter,
  validate(creditScoreRequestSchema),
  async (req, res) => {
    const b = req.body as z.infer<typeof creditScoreRequestSchema>;
    const ref = await db.transaction(async (trx) => {
      const { mobile, mobileHash } = await consumeVerification(b.verificationToken, 'score', trx);
      const customerId = await upsertCustomer(trx, mobile, mobileHash);
      await recordConsent(trx, {
        customerId,
        mobileHash,
        purpose: 'bureau',
        source: 'credit_score',
        ip: ip(req),
        userAgent: req.get('user-agent'),
      });
      const r = reference('CS');
      await trx('credit_score_requests').insert({
        reference_no: r,
        customer_id: customerId,
        full_name_enc: encrypt(b.fullName),
        pan_enc: encrypt(b.pan),
        pan_hash: lookupHash(b.pan),
        provider: env.BUREAU_PROVIDER,
      });
      return r;
    });
    res.status(201).json({ status: 'advisor_review', reference: ref });
  },
);

publicRouter.post('/callbacks', formLimiter, validate(callbackSchema), async (req, res) => {
  const b = req.body as CallbackInput;
  const id = await db.transaction(async (trx) => {
    const mobileHash = lookupHash(b.mobile);
    const [row] = await trx('callbacks')
      .insert({
        name: b.name,
        mobile_hash: mobileHash,
        mobile_enc: encrypt(b.mobile),
        product_slug: b.product,
        city: b.city,
        slot: b.slot,
      })
      .returning('id');
    await recordConsent(trx, {
      customerId: null,
      mobileHash,
      purpose: 'contact',
      source: 'callback',
      ip: ip(req),
      userAgent: req.get('user-agent'),
    });
    return (row as { id: string }).id;
  });
  res.status(201).json({ id });
});

publicRouter.post('/partners', formLimiter, validate(partnerSchema), async (req, res) => {
  const b = req.body as PartnerInput;
  const [row] = await db('partner_applications')
    .insert({
      name: b.name,
      mobile_hash: lookupHash(b.mobile),
      mobile_enc: encrypt(b.mobile),
      email_enc: encrypt(b.email),
      city: b.city,
      profession: b.profession,
      experience: b.experience,
    })
    .returning('id');
  res.status(201).json({ id: (row as { id: string }).id });
});

publicRouter.post('/grievances', formLimiter, validate(grievanceSchema), async (req, res) => {
  const b = req.body as GrievanceInput;
  const ticketNo = reference('GR');
  await db('grievances').insert({
    ticket_no: ticketNo,
    name: b.name,
    mobile_hash: lookupHash(b.mobile),
    mobile_enc: encrypt(b.mobile),
    reference_no: b.referenceNo || null,
    category: b.category,
    message: b.message,
    due_at: new Date(Date.now() + 30 * 86400_000),
  });
  res.status(201).json({ ticketNo });
});

const publicBlog = (r: Record<string, unknown>) => ({
  id: r.id,
  slug: r.slug,
  title: r.title,
  excerpt: r.excerpt,
  body: r.body,
  coverUrl: r.cover_url,
  publishedAt: r.published_at,
  metaTitle: r.meta_title,
  metaDescription: r.meta_description,
  ogImage: r.og_image,
  updatedAt: r.updated_at,
});

publicRouter.get(
  '/blogs',
  validate(z.object({ page: z.coerce.number().int().min(1).max(10_000).default(1) }), 'query'),
  async (_req, res) => {
    const { page } = res.locals.query as { page: number };
    const limit = 20;
    const base = db('blog_posts').where({ status: 'published' });
    const total = Number((await base.clone().count({ n: '*' }).first())?.n ?? 0);
    const rows = await base
      .clone()
      .orderBy('published_at', 'desc')
      .limit(limit)
      .offset((page - 1) * limit)
      .select(
        'id',
        'slug',
        'title',
        'excerpt',
        'cover_url',
        'published_at',
        'meta_title',
        'meta_description',
        'og_image',
        'updated_at',
      );
    res.set('cache-control', 'public, max-age=300').json({
      data: rows.map((r) => {
        const { body: _body, ...rest } = publicBlog(r as Record<string, unknown>);
        return rest;
      }),
      page,
      total,
    });
  },
);

publicRouter.get('/blogs/:slug', async (req, res) => {
  const slug = z
    .string()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .safeParse(req.params.slug);
  if (!slug.success) throw notFound('Blog post');
  const row = await db('blog_posts').where({ slug: slug.data, status: 'published' }).first();
  if (!row) throw notFound('Blog post');
  res.set('cache-control', 'public, max-age=300').json({ data: publicBlog(row as Record<string, unknown>) });
});

publicRouter.get('/page-seo', async (_req, res) => {
  const rows = await db('page_seo').select(
    'path',
    'meta_title',
    'meta_description',
    'og_title',
    'og_description',
    'noindex',
    'updated_at',
  );
  const data: Record<
    string,
    {
      metaTitle: string | null;
      metaDescription: string | null;
      ogTitle: string | null;
      ogDescription: string | null;
      noindex: boolean;
      updatedAt: string | Date;
    }
  > = {};
  for (const r of rows as Record<string, unknown>[]) {
    data[r.path as string] = {
      metaTitle: (r.meta_title as string | null) ?? null,
      metaDescription: (r.meta_description as string | null) ?? null,
      ogTitle: (r.og_title as string | null) ?? null,
      ogDescription: (r.og_description as string | null) ?? null,
      noindex: Boolean(r.noindex),
      updatedAt: r.updated_at as string | Date,
    };
  }
  res.set('cache-control', 'public, max-age=300').json({ data });
});

publicRouter.get('/page-content', async (_req, res) => {
  const { pageDocumentSchema } = await import('@dk/shared');
  const rows = await db('page_documents').select('path', 'published', 'published_at', 'updated_at');
  const data: Record<string, unknown> = {};
  for (const r of rows as Record<string, unknown>[]) {
    data[r.path as string] = {
      document: pageDocumentSchema.parse(r.published ?? {}),
      publishedAt: r.published_at,
      updatedAt: r.updated_at,
    };
  }
  res.set('cache-control', 'public, max-age=60').json({ data });
});

/** Published SEO landing pages for sitemap and discovery. */
publicRouter.get('/seo-landings', async (_req, res) => {
  const rows = await db('seo_landing_pages')
    .where({ status: 'published', robots_index: true })
    .select('path', 'updated_at', 'published_at', 'heading')
    .orderBy('path');
  res.set('cache-control', 'public, max-age=60').json({
    data: rows.map((r: Record<string, unknown>) => ({
      path: r.path,
      heading: r.heading,
      updatedAt: r.updated_at,
      publishedAt: r.published_at,
    })),
  });
});

const landingByPathQuery = z.object({
  path: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*){0,2}$/, 'Invalid landing page path'),
});

publicRouter.get('/seo-landings/by-path', validate(landingByPathQuery, 'query'), async (_req, res) => {
  const { path } = res.locals.query as z.infer<typeof landingByPathQuery>;
  const row = await db('seo_landing_pages as p')
    .leftJoin('seo_products as pr', 'pr.id', 'p.product_id')
    .leftJoin('seo_locations as st', 'st.id', 'p.state_id')
    .leftJoin('seo_locations as ct', 'ct.id', 'p.city_id')
    .where('p.path', path)
    .where('p.status', 'published')
    .select(
      'p.*',
      'pr.slug as product_slug',
      'pr.name as product_name',
      'st.name as state_name',
      'st.slug as state_slug',
      'ct.name as city_name',
      'ct.slug as city_slug',
    )
    .first();
  if (!row) throw notFound('Landing page');

  const faqs = await db('seo_landing_faqs').where({ page_id: row.id }).orderBy('sort_order');
  const links = await db('seo_landing_internal_links').where({ page_id: row.id }).orderBy('sort_order');

  res.set('cache-control', 'public, max-age=60').json({
    data: {
      id: row.id,
      path: row.path,
      heading: row.heading,
      shortDescription: row.short_description,
      mainDescription: row.main_description,
      subDescription: row.sub_description,
      featuredImage: row.featured_image,
      featuredImageAlt: row.featured_image_alt,
      metaTitle: row.meta_title,
      metaDescription: row.meta_description,
      metaKeywords: row.meta_keywords,
      focusKeyword: row.focus_keyword,
      canonicalUrl: row.canonical_url,
      ogTitle: row.og_title,
      ogDescription: row.og_description,
      ogImage: row.og_image,
      robotsIndex: Boolean(row.robots_index),
      robotsFollow: Boolean(row.robots_follow),
      schemaJson: row.schema_json,
      breadcrumbLabel: row.breadcrumb_label,
      publishedAt: row.published_at,
      updatedAt: row.updated_at,
      productSlug: row.product_slug,
      productName: row.product_name,
      stateName: row.state_name,
      stateSlug: row.state_slug,
      cityName: row.city_name,
      citySlug: row.city_slug,
      faqs: faqs.map((f: Record<string, unknown>) => ({
        question: f.question,
        answer: f.answer,
        sortOrder: f.sort_order,
      })),
      internalLinks: links.map((l: Record<string, unknown>) => ({
        label: l.label,
        href: l.href,
        sortOrder: l.sort_order,
      })),
    },
  });
});
