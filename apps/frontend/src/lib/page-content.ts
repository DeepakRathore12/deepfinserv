import { buildDefaultPageDocument, pageDocumentSchema, type PageDocument } from '@dk/shared';
import { api } from './api';

export interface PageContentPayload {
  document: PageDocument;
  publishedAt: string | null;
  updatedAt: string;
}

let cache: { at: number; data: Record<string, PageContentPayload> } | null = null;
const TTL_MS = 60_000;

export async function getPageContentMap(): Promise<Record<string, PageContentPayload>> {
  const now = Date.now();
  if (cache && now - cache.at < TTL_MS) return cache.data;
  try {
    const res = await api<{ data: Record<string, PageContentPayload> }>('/page-content', {
      next: { revalidate: 60 },
    });
    cache = { at: now, data: res.data ?? {} };
    return cache.data;
  } catch {
    return cache?.data ?? {};
  }
}

/** Published document for a path, merged over code defaults so missing fields never blank the UI. */
export async function getPageContent(path: string): Promise<PageDocument> {
  const defaults = buildDefaultPageDocument(path);
  const map = await getPageContentMap();
  const raw = map[path]?.document;
  if (!raw) return defaults;
  const published = pageDocumentSchema.parse(raw);
  return {
    seo: { ...defaults.seo, ...published.seo },
    onPage: {
      h1: published.onPage.h1 || defaults.onPage.h1,
      intro: published.onPage.intro || defaults.onPage.intro,
    },
    faqs: published.faqs?.length ? published.faqs : defaults.faqs,
    sections: { ...defaults.sections, ...published.sections },
  };
}
