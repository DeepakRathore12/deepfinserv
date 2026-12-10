import { RESERVED_LANDING_ROOTS } from '@dk/shared';
import { api } from './api';

export interface PublicLanding {
  id: string;
  path: string;
  heading: string;
  shortDescription: string;
  mainDescription: string;
  subDescription: string;
  featuredImage: string | null;
  featuredImageAlt: string | null;
  metaTitle: string | null;
  metaDescription: string | null;
  canonicalUrl: string | null;
  ogTitle: string | null;
  ogDescription: string | null;
  ogImage: string | null;
  robotsIndex: boolean;
  robotsFollow: boolean;
  schemaJson: Record<string, unknown> | null;
  breadcrumbLabel: string | null;
  publishedAt: string | null;
  updatedAt: string;
  productSlug: string;
  productName: string;
  stateName: string | null;
  stateSlug: string | null;
  cityName: string | null;
  citySlug: string | null;
  faqs: { question: string; answer: string }[];
  internalLinks: { label: string; href: string }[];
}

export interface LandingSitemapRow {
  path: string;
  heading: string;
  updatedAt: string;
  publishedAt: string | null;
}

export function isReservedLandingRoot(slug: string): boolean {
  return (RESERVED_LANDING_ROOTS as readonly string[]).includes(slug);
}

export async function getPublishedLanding(path: string): Promise<PublicLanding | null> {
  try {
    const res = await api<{ data: PublicLanding }>(`/seo-landings/by-path?path=${encodeURIComponent(path)}`, {
      next: { revalidate: 60 },
    });
    return res.data;
  } catch {
    return null;
  }
}

export async function listPublishedLandings(): Promise<LandingSitemapRow[]> {
  try {
    const res = await api<{ data: LandingSitemapRow[] }>('/seo-landings', {
      next: { revalidate: 60 },
    });
    return res.data ?? [];
  } catch {
    return [];
  }
}
