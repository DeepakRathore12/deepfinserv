import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { JsonLd } from '@/components/ui/JsonLd';
import { listPublishedBlogs } from '@/lib/blogs';
import { getPageContent } from '@/lib/page-content';
import { resolvePageMetadata } from '@/lib/page-seo';
import { breadcrumbLd, webPageLd } from '@/lib/seo';

export const revalidate = 60;

const FALLBACK_DESC = 'Guides on loans, eligibility and comparing offers from banks and NBFCs.';

export async function generateMetadata(): Promise<Metadata> {
  const content = await getPageContent('/blog');
  return resolvePageMetadata({
    title: content.seo.metaTitle || 'Blog',
    description: content.seo.metaDescription || FALLBACK_DESC,
    path: '/blog',
    noindex: content.seo.noindex,
  });
}

export default async function BlogIndexPage() {
  const [posts, content] = await Promise.all([listPublishedBlogs(), getPageContent('/blog')]);
  const title = content.onPage.h1 || 'Blog';
  const description = content.onPage.intro || FALLBACK_DESC;
  return (
    <>
      <JsonLd
        data={[
          webPageLd(title, '/blog', description),
          breadcrumbLd([
            { name: 'Home', path: '/' },
            { name: 'Blog', path: '/blog' },
          ]),
        ]}
      />
      <section className="container-site py-12 sm:py-16">
        <h1 className="h-display text-[clamp(28px,4vw,44px)] text-ink">{title}</h1>
        <p className="mt-3 max-w-2xl text-muted">{description}</p>
        {posts.length === 0 ? (
          <p className="mt-10 text-muted">Articles will appear here once published.</p>
        ) : (
          <ul className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {posts.map((p) => (
              <li key={p.id}>
                <Link
                  href={`/blog/${p.slug}`}
                  className="block h-full rounded-2xl border border-hairline bg-white p-6 no-underline transition hover:border-indigo/40"
                >
                  <h2 className="text-lg font-extrabold text-ink">{p.title}</h2>
                  {p.excerpt ? <p className="mt-2 text-sm text-muted">{p.excerpt}</p> : null}
                  {p.publishedAt ? (
                    <p className="mt-4 text-xs font-semibold tracking-wide text-muted uppercase">
                      {new Date(p.publishedAt).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </p>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <SiteFooter />
    </>
  );
}
