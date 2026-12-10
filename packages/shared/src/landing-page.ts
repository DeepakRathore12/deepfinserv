import { z } from 'zod';

export const LANDING_STATUSES = ['draft', 'published', 'archived'] as const;
export type LandingStatus = (typeof LANDING_STATUSES)[number];

export const locationTypes = ['state', 'city'] as const;

/** Top-level path segments reserved by the marketing site — landing catch-all must not steal these. */
export const RESERVED_LANDING_ROOTS = [
  'loans',
  'blog',
  'about',
  'apply',
  'admin',
  'seo',
  'calculators',
  'contact',
  'partner',
  'grievance',
  'lending-partners',
  'privacy',
  'terms',
  'credit-score',
  'api',
  '_next',
  'sitemap.xml',
  'robots.txt',
  'favicon.ico',
] as const;

export const slugPartSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and hyphens')
  .min(2)
  .max(80);

export const landingFaqSchema = z.object({
  id: z.string().uuid().optional(),
  question: z.string().trim().min(1).max(300),
  answer: z.string().trim().min(1).max(5000),
  sortOrder: z.number().int().min(0).max(999).optional().default(0),
});

export const landingInternalLinkSchema = z.object({
  id: z.string().uuid().optional(),
  label: z.string().trim().min(1).max(120),
  href: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .refine(
      (h) => /^(?:https?:\/\/|\/(?!\/))[^\s]*$/i.test(h),
      'Link must be a safe http(s) URL or site-relative path starting with /',
    ),
  sortOrder: z.number().int().min(0).max(999).optional().default(0),
});

const htmlField = (max: number) => z.string().max(max).optional().default('');

/** Empty / whitespace strings become null so optional URL fields do not fail Zod `.url()`. */
const optionalUrl = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
  z
    .string()
    .trim()
    .url()
    .max(500)
    .refine((u) => /^https?:\/\//i.test(u), 'Must be an http(s) URL')
    .nullable()
    .optional(),
);

const optionalText = (max: number) =>
  z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
    z.string().trim().max(max).nullable().optional(),
  );

export const landingPageWriteSchema = z.object({
  productId: z.string().uuid(),
  stateId: z.string().uuid().nullable().optional(),
  cityId: z.string().uuid().nullable().optional(),
  heading: z.string().trim().min(3).max(200),
  /** Full public path without leading slash, e.g. personal-loan/madhya-pradesh/indore */
  path: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*){0,2}$/, 'Invalid path')
    .max(240),
  shortDescription: htmlField(20_000),
  mainDescription: htmlField(200_000),
  subDescription: htmlField(50_000),
  featuredImage: optionalUrl,
  featuredImageAlt: optionalText(200),
  metaTitle: optionalText(200),
  metaDescription: optionalText(320),
  metaKeywords: optionalText(500),
  focusKeyword: optionalText(120),
  secondaryKeywords: optionalText(500),
  canonicalUrl: optionalUrl,
  ogTitle: optionalText(200),
  ogDescription: optionalText(320),
  ogImage: optionalUrl,
  robotsIndex: z.boolean().optional().default(true),
  robotsFollow: z.boolean().optional().default(true),
  schemaJson: z.unknown().nullable().optional(),
  breadcrumbLabel: z.string().trim().max(120).nullable().optional(),
  status: z.enum(LANDING_STATUSES).optional().default('draft'),
  faqs: z.array(landingFaqSchema).max(40).optional().default([]),
  internalLinks: z.array(landingInternalLinkSchema).max(30).optional().default([]),
});

export type LandingPageWrite = z.infer<typeof landingPageWriteSchema>;

export const landingStatusPatchSchema = z.object({
  status: z.enum(LANDING_STATUSES),
});

export const landingBulkSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(100),
  action: z.enum(['publish', 'unpublish', 'archive', 'delete']),
});

export const seoProductWriteSchema = z.object({
  slug: slugPartSchema,
  name: z.string().trim().min(2).max(120),
  active: z.boolean().optional().default(true),
});

export const seoLocationWriteSchema = z.object({
  type: z.enum(locationTypes),
  parentId: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(2).max(120),
  slug: slugPartSchema,
});

/** Build path from product + optional state/city slugs. */
export function buildLandingPath(
  productSlug: string,
  stateSlug?: string | null,
  citySlug?: string | null,
): string {
  const parts = [productSlug];
  if (stateSlug) parts.push(stateSlug);
  if (citySlug) parts.push(citySlug);
  return parts.join('/');
}

export function isReservedLandingRoot(productSlug: string): boolean {
  return (RESERVED_LANDING_ROOTS as readonly string[]).includes(productSlug);
}

/** Soft SEO length hints for the portal (not hard validation). */
export function landingSeoLengthHints(meta: {
  metaTitle?: string | null;
  metaDescription?: string | null;
  heading?: string | null;
  focusKeyword?: string | null;
}) {
  const title = meta.metaTitle?.length ?? 0;
  const desc = meta.metaDescription?.length ?? 0;
  return {
    titleChars: title,
    titleOk: title === 0 || (title >= 30 && title <= 60),
    descriptionChars: desc,
    descriptionOk: desc === 0 || (desc >= 120 && desc <= 160),
    missingH1: !(meta.heading && meta.heading.trim().length > 0),
    missingFocusKeyword: !(meta.focusKeyword && meta.focusKeyword.trim().length > 0),
  };
}

/** Strip tags roughly for doorway / uniqueness checks. */
export function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const MIN_LANDING_BODY_CHARS = 280;

/** Doorway heuristic: location pages need enough unique body text. */
export function landingBodyTooThin(mainHtml: string, hasLocation: boolean): boolean {
  if (!hasLocation) return false;
  return stripHtml(mainHtml).length < MIN_LANDING_BODY_CHARS;
}

export const DEFAULT_SEO_PRODUCTS = [
  { slug: 'personal-loan', name: 'Personal Loan' },
  { slug: 'home-loan', name: 'Home Loan' },
  { slug: 'loan-against-property', name: 'Loan Against Property' },
  { slug: 'business-loan', name: 'Business Loan' },
  { slug: 'balance-transfer', name: 'Balance Transfer' },
  { slug: 'credit-cards', name: 'Credit Card' },
] as const;

/** Seed states + a few major cities for launch. */
export const DEFAULT_SEO_STATES: { slug: string; name: string; cities: { slug: string; name: string }[] }[] =
  [
    {
      slug: 'madhya-pradesh',
      name: 'Madhya Pradesh',
      cities: [
        { slug: 'indore', name: 'Indore' },
        { slug: 'bhopal', name: 'Bhopal' },
        { slug: 'jabalpur', name: 'Jabalpur' },
      ],
    },
    {
      slug: 'maharashtra',
      name: 'Maharashtra',
      cities: [
        { slug: 'mumbai', name: 'Mumbai' },
        { slug: 'pune', name: 'Pune' },
        { slug: 'nagpur', name: 'Nagpur' },
      ],
    },
    {
      slug: 'delhi',
      name: 'Delhi',
      cities: [{ slug: 'new-delhi', name: 'New Delhi' }],
    },
    {
      slug: 'karnataka',
      name: 'Karnataka',
      cities: [
        { slug: 'bengaluru', name: 'Bengaluru' },
        { slug: 'mysuru', name: 'Mysuru' },
      ],
    },
    {
      slug: 'tamil-nadu',
      name: 'Tamil Nadu',
      cities: [
        { slug: 'chennai', name: 'Chennai' },
        { slug: 'coimbatore', name: 'Coimbatore' },
      ],
    },
    {
      slug: 'gujarat',
      name: 'Gujarat',
      cities: [
        { slug: 'ahmedabad', name: 'Ahmedabad' },
        { slug: 'surat', name: 'Surat' },
      ],
    },
    {
      slug: 'rajasthan',
      name: 'Rajasthan',
      cities: [
        { slug: 'jaipur', name: 'Jaipur' },
        { slug: 'udaipur', name: 'Udaipur' },
      ],
    },
    {
      slug: 'uttar-pradesh',
      name: 'Uttar Pradesh',
      cities: [
        { slug: 'lucknow', name: 'Lucknow' },
        { slug: 'noida', name: 'Noida' },
      ],
    },
    {
      slug: 'telangana',
      name: 'Telangana',
      cities: [{ slug: 'hyderabad', name: 'Hyderabad' }],
    },
    {
      slug: 'west-bengal',
      name: 'West Bengal',
      cities: [{ slug: 'kolkata', name: 'Kolkata' }],
    },
  ];
