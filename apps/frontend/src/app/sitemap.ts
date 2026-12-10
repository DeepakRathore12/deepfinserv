import type { MetadataRoute } from 'next';
import { CALCULATOR_SLUGS, PRODUCT_SLUGS } from '@dk/shared';
import { listPublishedBlogs } from '@/lib/blogs';
import { getPageSeoMap } from '@/lib/page-seo';
import { listPublishedLandings } from '@/lib/seo-landings';
import { SITE } from '@/lib/site';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const [seoMap, blogs, landings] = await Promise.all([
    getPageSeoMap(),
    listPublishedBlogs(),
    listPublishedLandings(),
  ]);

  const page = (
    path: string,
    priority: number,
    changeFrequency: 'daily' | 'weekly' | 'monthly' = 'weekly',
  ) => {
    const updated = seoMap[path]?.updatedAt;
    return {
      url: `${SITE.url}${path}`,
      lastModified: updated ? new Date(updated) : now,
      changeFrequency,
      priority,
    };
  };

  return [
    page('/', 1, 'daily'),
    page('/loans', 0.9),
    ...PRODUCT_SLUGS.map((s) => page(`/loans/${s}`, 0.9)),
    ...CALCULATOR_SLUGS.map((s) => page(`/calculators/${s}`, 0.7)),
    page('/contact', 0.5, 'monthly'),
    page('/partner', 0.5, 'monthly'),
    page('/grievance', 0.4, 'monthly'),
    page('/lending-partners', 0.5, 'monthly'),
    page('/about', 0.4, 'monthly'),
    page('/privacy', 0.2, 'monthly'),
    page('/terms', 0.2, 'monthly'),
    page('/blog', 0.7, 'daily'),
    ...blogs.map((b) => ({
      url: `${SITE.url}/blog/${b.slug}`,
      lastModified: new Date(b.updatedAt || b.publishedAt || now),
      changeFrequency: 'weekly' as const,
      priority: 0.6,
    })),
    ...landings.map((l) => ({
      url: `${SITE.url}/${l.path}`,
      lastModified: new Date(l.updatedAt || l.publishedAt || now),
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    })),
  ];
}
