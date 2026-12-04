import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { JsonLd } from '@/components/ui/JsonLd';
import { getPublishedBlog, listPublishedBlogs } from '@/lib/blogs';
import { markdownToHtml } from '@/lib/markdown';
import { pageMetadata } from '@/lib/seo';
import { articleLd, breadcrumbLd } from '@/lib/seo';

export const revalidate = 300;

type Params = { params: Promise<{ slug: string }> };

export async function generateStaticParams() {
  const posts = await listPublishedBlogs();
  return posts.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPublishedBlog(slug);
  if (!post) return {};
  return pageMetadata({
    title: post.metaTitle || post.title,
    description: post.metaDescription || post.excerpt || post.title,
    path: `/blog/${post.slug}`,
  });
}

export default async function BlogPostPage({ params }: Params) {
  const { slug } = await params;
  const post = await getPublishedBlog(slug);
  if (!post) notFound();
  const html = markdownToHtml(post.body || '');
  const description = post.metaDescription || post.excerpt || post.title;

  return (
    <>
      <JsonLd
        data={[
          articleLd({
            title: post.title,
            description,
            path: `/blog/${post.slug}`,
            publishedAt: post.publishedAt,
            updatedAt: post.updatedAt,
            image: post.ogImage || post.coverUrl,
          }),
          breadcrumbLd([
            { name: 'Home', path: '/' },
            { name: 'Blog', path: '/blog' },
            { name: post.title, path: `/blog/${post.slug}` },
          ]),
        ]}
      />
      <article className="container-site py-12 sm:py-16">
        <p className="text-sm text-muted">
          <Link href="/blog" className="font-semibold text-indigo no-underline">
            Blog
          </Link>
        </p>
        <h1 className="h-display mt-3 max-w-3xl text-[clamp(28px,4vw,44px)] text-ink">{post.title}</h1>
        {post.publishedAt ? (
          <p className="mt-3 text-sm text-muted">
            {new Date(post.publishedAt).toLocaleDateString('en-IN', {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
          </p>
        ) : null}
        {post.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={post.coverUrl} alt="" className="mt-8 max-h-[420px] w-full rounded-2xl object-cover" />
        ) : null}
        <div
          className="prose-dk mt-10 max-w-[760px] text-[15.5px] leading-[1.7] text-[#3B4060] [&_a]:font-semibold [&_a]:text-indigo [&_code]:rounded [&_code]:bg-surface [&_code]:px-1 [&_h1]:mt-8 [&_h1]:mb-3 [&_h1]:font-display [&_h1]:text-[28px] [&_h1]:font-extrabold [&_h1]:text-ink [&_h2]:mt-10 [&_h2]:mb-3 [&_h2]:font-display [&_h2]:text-[24px] [&_h2]:font-extrabold [&_h2]:text-ink [&_h3]:mt-8 [&_h3]:mb-2 [&_h3]:font-display [&_h3]:text-[20px] [&_h3]:font-extrabold [&_h3]:text-ink [&_li]:mb-1.5 [&_ol]:mb-4 [&_ol]:pl-5 [&_p]:mb-4 [&_pre]:mb-4 [&_pre]:overflow-x-auto [&_pre]:rounded-xl [&_pre]:bg-surface [&_pre]:p-4 [&_ul]:mb-4 [&_ul]:pl-5"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </article>
      <SiteFooter />
    </>
  );
}
