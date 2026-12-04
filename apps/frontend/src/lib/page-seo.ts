import { api } from './api';
import { pageMetadata, type PageMetaInput } from './seo';
import type { Metadata } from 'next';

export interface PageSeoEntry {
  metaTitle: string | null;
  metaDescription: string | null;
  ogTitle: string | null;
  ogDescription: string | null;
  noindex: boolean;
  updatedAt: string;
}

let cache: { at: number; data: Record<string, PageSeoEntry> } | null = null;
const TTL_MS = 60_000;

/** All page SEO rows from the API, cached briefly in this process. */
export async function getPageSeoMap(): Promise<Record<string, PageSeoEntry>> {
  const now = Date.now();
  if (cache && now - cache.at < TTL_MS) return cache.data;
  try {
    const res = await api<{ data: Record<string, PageSeoEntry> }>('/page-seo', {
      next: { revalidate: 300 },
    });
    cache = { at: now, data: res.data ?? {} };
    return cache.data;
  } catch {
    return cache?.data ?? {};
  }
}

export async function getPageSeoEntry(path: string): Promise<PageSeoEntry | null> {
  const map = await getPageSeoMap();
  return map[path] ?? null;
}

/** Hard-coded defaults merged with any SEO portal override for this path. */
export async function resolvePageMetadata(base: PageMetaInput): Promise<Metadata> {
  const o = await getPageSeoEntry(base.path);
  return pageMetadata({
    title: o?.metaTitle?.trim() || base.title,
    description: o?.metaDescription?.trim() || base.description,
    ogTitle: o?.ogTitle?.trim() || base.ogTitle,
    ogDescription: o?.ogDescription?.trim() || base.ogDescription,
    ogImage: base.ogImage,
    path: base.path,
    noindex: o?.noindex ?? base.noindex,
    nofollow: base.nofollow,
  });
}
