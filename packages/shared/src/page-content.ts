import { z } from 'zod';
import {
  CALCULATOR_SLUGS,
  PRODUCT_SLUGS,
  PRODUCTS,
  type CalculatorSlug,
  type ProductSlug,
} from './catalogue';

export const PAGE_CONTENT_PATHS = [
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
] as const;

export type PageContentPath = (typeof PAGE_CONTENT_PATHS)[number] | string;

const faqSchema = z.object({
  q: z.string().trim().min(1).max(300),
  a: z.string().trim().min(1).max(2000),
});

export const pageSeoFieldsSchema = z.object({
  metaTitle: z.string().trim().max(200).nullable().optional(),
  metaDescription: z.string().trim().max(320).nullable().optional(),
  ogTitle: z.string().trim().max(200).nullable().optional(),
  ogDescription: z.string().trim().max(320).nullable().optional(),
  ogImage: z
    .string()
    .trim()
    .max(500)
    .refine((u) => !u || /^https?:\/\//i.test(u), 'Must be an http(s) URL')
    .nullable()
    .optional(),
  noindex: z.boolean().optional().default(false),
});

export const pageDocumentSchema = z.object({
  seo: pageSeoFieldsSchema.default({ noindex: false }),
  onPage: z
    .object({
      h1: z.string().trim().max(200).optional().default(''),
      intro: z.string().trim().max(2000).optional().default(''),
    })
    .default({ h1: '', intro: '' }),
  faqs: z.array(faqSchema).max(30).optional().default([]),
  /** Free-form section strings (hero eyebrow, process title, prose body, etc.). */
  sections: z.record(z.string(), z.string().max(50_000)).optional().default({}),
});

export type PageDocument = z.infer<typeof pageDocumentSchema>;

const CALC_META: Record<CalculatorSlug, { tab: string; title: string; description: string }> = {
  emi: {
    tab: 'EMI',
    title: 'EMI Calculator with Yearly Repayment Schedule',
    description:
      'Work out your monthly EMI, total interest and a year-by-year repayment schedule for any loan.',
  },
  eligibility: {
    tab: 'Eligibility',
    title: 'Loan Eligibility Calculator',
    description: 'See how much you can borrow based on your income, existing EMIs, interest rate and tenure.',
  },
  'balance-transfer': {
    tab: 'Balance transfer',
    title: 'Balance Transfer Savings Calculator',
    description: 'Check how much you save by moving your loan to a lower rate, after the transfer fee.',
  },
  prepayment: {
    tab: 'Prepayment',
    title: 'Loan Prepayment Calculator',
    description:
      'See how much interest you save and how much sooner your loan closes with a part prepayment.',
  },
};

function doc(partial: {
  seo?: z.input<typeof pageSeoFieldsSchema>;
  onPage?: { h1?: string; intro?: string };
  faqs?: { q: string; a: string }[];
  sections?: Record<string, string>;
}): PageDocument {
  return pageDocumentSchema.parse({
    seo: { noindex: false, ...partial.seo },
    onPage: { h1: '', intro: '', ...partial.onPage },
    faqs: partial.faqs ?? [],
    sections: partial.sections ?? {},
  });
}

/** Default published copy matching today's hard-coded site, used to seed page_documents. */
export function buildDefaultPageDocument(path: string): PageDocument {
  if (path === '/') {
    return doc({
      seo: {
        metaTitle: 'DeepFinCorp: Get Loans from Top Banks and NBFCs',
        metaDescription:
          'Compare and apply for personal, home, business and other loans from RBI-regulated banks and NBFCs. Free for borrowers.',
      },
      onPage: {
        h1: 'One application. Offers from top banks and NBFCs.',
        intro:
          'Tell us what you need and see the offers you qualify for in two minutes. A DeepFinCorp loan expert then handles the paperwork until the money is in your account.',
      },
      faqs: [
        {
          q: 'Is DeepFinCorp a bank?',
          a: 'No. DeepFinCorp is a loan distributor (DSA). Loans are sanctioned and disbursed by our partner banks and NBFCs under their own credit policies.',
        },
        {
          q: 'Do I pay DeepFinCorp any fee?',
          a: 'No. Our service is free for borrowers. Lenders pay us. Never pay anyone who claims to be from DeepFinCorp for an approval.',
        },
        {
          q: 'Is my data safe?',
          a: 'Your details are shared only with lenders you choose to apply to, with your consent.',
        },
        {
          q: 'Will checking my CIBIL score lower it?',
          a: 'No. Checking your own score is a soft enquiry and has no effect on it.',
        },
        {
          q: 'Which banks do you work with?',
          a: 'Public and private sector banks, NBFCs and housing finance companies, all regulated by the RBI or the NHB. See the full list on our lending partners page.',
        },
      ],
      sections: {
        heroEyebrow: 'Free credit report with every application',
        heroStat1Value: '₹0',
        heroStat1Label: 'Our fee to you',
        heroStat2Value: '2 min',
        heroStat2Label: 'To see your offers',
        heroStat3Value: '9',
        heroStat3Label: 'Loan and card products',
        heroStat4Value: '1 expert',
        heroStat4Label: 'With you till disbursal',
        processTitle: 'Easy, quick, and handled for you',
        processCta: 'Get started',
        faqTitle: 'Questions people ask us',
      },
    });
  }

  if (path === '/loans') {
    return doc({
      seo: {
        metaTitle: 'All Loans and Credit Cards',
        metaDescription:
          'Compare personal, home, business, property, education and car loans, balance transfers and credit cards from banks and NBFCs.',
      },
      onPage: {
        h1: 'All Loans and Credit Cards',
        intro:
          'Compare personal, home, business, property, education and car loans, balance transfers and credit cards from banks and NBFCs.',
      },
    });
  }

  if (path.startsWith('/loans/')) {
    const slug = path.slice('/loans/'.length) as ProductSlug;
    const p = PRODUCTS[slug];
    if (p) {
      return doc({
        seo: { metaTitle: p.meta.title, metaDescription: p.meta.description },
        onPage: { h1: p.name, intro: p.tag },
        faqs: p.faqs,
        sections: {
          short: p.short,
          cardLine: p.card.line,
          cardFoot: p.card.foot,
        },
      });
    }
  }

  if (path.startsWith('/calculators/')) {
    const tool = path.slice('/calculators/'.length) as CalculatorSlug;
    const m = CALC_META[tool];
    if (m) {
      return doc({
        seo: { metaTitle: m.title, metaDescription: m.description },
        onPage: { h1: m.title, intro: m.description },
        sections: { tab: m.tab },
      });
    }
  }

  const prose: Record<string, { title: string; description: string; body?: string }> = {
    '/about': {
      title: 'About DeepFinCorp',
      description:
        'DeepFinCorp is a loan distributor helping borrowers compare and apply for loans from RBI-regulated banks and NBFCs, free of charge.',
    },
    '/contact': {
      title: 'Request a Callback from a Loan Expert',
      description:
        'Ask a DeepFinCorp loan expert to call you at a time that suits you. Free, with no obligation.',
    },
    '/partner': {
      title: 'Become a DeepFinCorp Partner',
      description:
        'Chartered accountants, agents, brokers and dealers: refer loan customers and earn a payout on every disbursal.',
    },
    '/grievance': {
      title: 'Grievance Redressal',
      description:
        'Raise a complaint with DeepFinCorp. We acknowledge within 24 hours and aim to resolve within 7 working days.',
    },
    '/lending-partners': {
      title: 'Our Lending Partners',
      description:
        'The banks, NBFCs and housing finance companies DeepFinCorp works with, as required under the RBI Digital Lending Directions, 2025.',
    },
    '/privacy': {
      title: 'Privacy Policy',
      description:
        'How DeepFinCorp collects, uses, shares and protects your personal data, and how to withdraw consent.',
    },
    '/terms': {
      title: 'Terms of Use',
      description: 'Terms for using the DeepFinCorp website and loan comparison service.',
    },
    '/blog': {
      title: 'Blog',
      description: 'Guides on loans, eligibility and comparing offers from banks and NBFCs.',
    },
  };

  const p = prose[path];
  if (p) {
    return doc({
      seo: { metaTitle: p.title, metaDescription: p.description },
      onPage: { h1: p.title.replace(' | DeepFinCorp', ''), intro: p.description },
      sections: p.body ? { body: p.body } : {},
    });
  }

  return doc({});
}

export function buildAllDefaultPageDocuments(): Record<string, PageDocument> {
  const out: Record<string, PageDocument> = {};
  for (const path of PAGE_CONTENT_PATHS) out[path] = buildDefaultPageDocument(path);
  return out;
}

/** Soft SEO length hints for the portal UI (not hard validation). */
export function seoLengthHints(seo: PageDocument['seo']) {
  const title = seo.metaTitle?.length ?? 0;
  const desc = seo.metaDescription?.length ?? 0;
  return {
    titleChars: title,
    titleOk: title === 0 || (title >= 30 && title <= 60),
    descriptionChars: desc,
    descriptionOk: desc === 0 || (desc >= 120 && desc <= 160),
    missingH1: false,
  };
}

export function isKnownPagePath(path: string): boolean {
  return (PAGE_CONTENT_PATHS as readonly string[]).includes(path);
}
