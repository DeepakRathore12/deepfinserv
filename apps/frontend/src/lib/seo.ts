import type { Metadata } from 'next';
import { SITE } from './site';

export interface PageMetaInput {
  title: string;
  description: string;
  path: string;
  noindex?: boolean;
  nofollow?: boolean;
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
}

const allowIndexing = process.env.NEXT_PUBLIC_ALLOW_INDEXING !== 'false';

export function pageMetadata({
  title,
  description,
  path,
  noindex,
  nofollow,
  ogTitle,
  ogDescription,
  ogImage,
}: PageMetaInput): Metadata {
  const cleanTitle = title.replace(/\s*\|\s*DeepFinCorp$/i, '').trim() || title;
  const url = `${SITE.url}${path}`;
  const socialImage = ogImage || `${SITE.url}/og-image.png`;
  return {
    title: cleanTitle,
    description,
    alternates: { canonical: url },
    openGraph: {
      title: ogTitle || cleanTitle,
      description: ogDescription || description,
      url,
      siteName: SITE.name,
      type: 'website',
      locale: 'en_IN',
      images: [{ url: socialImage }],
    },
    twitter: {
      card: 'summary_large_image',
      title: ogTitle || cleanTitle,
      description: ogDescription || description,
      images: [socialImage],
    },
    robots: allowIndexing ? { index: !noindex, follow: !nofollow } : { index: false, follow: false },
  };
}

export interface Crumb {
  name: string;
  path: string;
}

export const organizationLd = () => ({
  '@context': 'https://schema.org',
  '@type': 'FinancialService',
  name: SITE.name,
  url: SITE.url,
  logo: `${SITE.url}/logo.png`,
  image: `${SITE.url}/og-image.png`,
  ...(SITE.legalName ? { legalName: SITE.legalName } : {}),
  ...(SITE.email ? { email: SITE.email } : {}),
  description: SITE.description,
  areaServed: 'IN',
});

export const websiteLd = () => ({
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: SITE.name,
  url: SITE.url,
});

export const webPageLd = (name: string, path: string, description: string) => ({
  '@context': 'https://schema.org',
  '@type': 'WebPage',
  name,
  description,
  url: `${SITE.url}${path}`,
});

export const breadcrumbLd = (crumbs: Crumb[]) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: crumbs.map((c, i) => ({
    '@type': 'ListItem',
    position: i + 1,
    name: c.name,
    item: `${SITE.url}${c.path}`,
  })),
});

export const serviceLd = (name: string, path: string, description: string) => ({
  '@context': 'https://schema.org',
  '@type': 'Service',
  serviceType: name,
  name,
  description,
  url: `${SITE.url}${path}`,
  areaServed: 'IN',
  provider: { '@type': 'FinancialService', name: SITE.name, url: SITE.url },
});

export const articleLd = (opts: {
  title: string;
  description: string;
  path: string;
  publishedAt?: string | null;
  updatedAt?: string | null;
  image?: string | null;
}) => ({
  '@context': 'https://schema.org',
  '@type': 'Article',
  headline: opts.title,
  description: opts.description,
  url: `${SITE.url}${opts.path}`,
  datePublished: opts.publishedAt ?? undefined,
  dateModified: opts.updatedAt ?? opts.publishedAt ?? undefined,
  image: opts.image ?? undefined,
  author: { '@type': 'Organization', name: SITE.name, url: SITE.url },
  publisher: {
    '@type': 'Organization',
    name: SITE.name,
    url: SITE.url,
    logo: { '@type': 'ImageObject', url: `${SITE.url}/logo.png` },
  },
});
