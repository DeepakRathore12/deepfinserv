import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { FaqList } from '@/components/ui/FaqList';
import { JsonLd } from '@/components/ui/JsonLd';
import { breadcrumbLd, pageMetadata, serviceLd, webPageLd } from '@/lib/seo';
import { getPublishedLanding, isReservedLandingRoot, listPublishedLandings } from '@/lib/seo-landings';
import { SITE } from '@/lib/site';

export const revalidate = 60;

type Params = { params: Promise<{ product: string; location?: string[] }> };

export async function generateStaticParams() {
  const rows = await listPublishedLandings();
  return rows.map((r) => {
    const [product, ...location] = r.path.split('/');
    return { product: product!, location: location.length ? location : undefined };
  });
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { product, location } = await params;
  if (isReservedLandingRoot(product)) return {};
  const path = [product, ...(location ?? [])].join('/');
  const page = await getPublishedLanding(path);
  if (!page) return {};
  const title = page.metaTitle || page.heading;
  const description = page.metaDescription || SITE.description;
  const meta = pageMetadata({
    title,
    description,
    path: `/${page.path}`,
    noindex: !page.robotsIndex,
    nofollow: !page.robotsFollow,
    ogTitle: page.ogTitle || undefined,
    ogDescription: page.ogDescription || undefined,
    ogImage: page.ogImage || undefined,
  });
  if (page.canonicalUrl) {
    meta.alternates = { canonical: page.canonicalUrl };
  }
  return meta;
}

export default async function SeoLandingPage({ params }: Params) {
  const { product, location } = await params;
  if (isReservedLandingRoot(product)) notFound();
  const path = [product, ...(location ?? [])].join('/');
  const page = await getPublishedLanding(path);
  if (!page) notFound();

  const crumbs = [
    { name: 'Home', path: '/' },
    { name: page.productName, path: `/loans/${page.productSlug}` },
  ];
  if (page.stateSlug && page.stateName) {
    crumbs.push({ name: page.stateName, path: `/${page.productSlug}/${page.stateSlug}` });
  }
  if (page.citySlug && page.cityName) {
    crumbs.push({
      name: page.breadcrumbLabel || page.cityName,
      path: `/${page.path}`,
    });
  }

  const description = page.metaDescription || page.heading;
  const ld: object[] = [
    webPageLd(page.heading, `/${page.path}`, description),
    serviceLd(page.heading, `/${page.path}`, description),
    breadcrumbLd(crumbs),
  ];
  if (page.schemaJson && typeof page.schemaJson === 'object') {
    ld.push(page.schemaJson);
  }

  return (
    <>
      <JsonLd data={ld} />
      <section className="bg-surface">
        <div className="container-site flex flex-col gap-4 pt-8 sm:pt-14 pb-8">
          <Breadcrumbs items={crumbs} />
          <h1 className="m-0 max-w-[820px] font-display text-[clamp(28px,4.6vw,48px)] leading-[1.15] font-bold tracking-[-0.03em]">
            {page.heading}
          </h1>
          {page.shortDescription ? (
            <div
              className="prose-dk max-w-[720px] text-base sm:text-[17px] leading-relaxed text-muted"
              dangerouslySetInnerHTML={{ __html: page.shortDescription }}
            />
          ) : null}
          {page.featuredImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={page.featuredImage}
              alt={page.featuredImageAlt || page.heading}
              className="mt-2 max-h-[360px] w-full max-w-3xl rounded-3xl object-cover"
            />
          ) : null}
          <div className="flex flex-wrap gap-2.5 pt-2">
            <Link href={`/apply?product=${page.productSlug}`} className="btn btn-primary">
              Apply now
            </Link>
            <Link href={`/loans/${page.productSlug}`} className="btn btn-ghost">
              Product details
            </Link>
          </div>
        </div>
      </section>
      <section>
        <div className="container-site py-10 sm:py-14">
          {page.mainDescription ? (
            <div
              className="prose-dk max-w-[760px] text-[15.5px] leading-[1.7] text-[#3B4060] [&_h2]:mt-10 [&_h2]:mb-3 [&_h2]:font-display [&_h2]:text-[24px] [&_h2]:font-extrabold [&_h2]:text-ink [&_li]:mb-1.5 [&_p]:mb-4 [&_ul]:pl-5"
              dangerouslySetInnerHTML={{ __html: page.mainDescription }}
            />
          ) : null}
          {page.subDescription ? (
            <div
              className="prose-dk mt-8 max-w-[760px] text-[15.5px] leading-[1.7] text-[#3B4060]"
              dangerouslySetInnerHTML={{ __html: page.subDescription }}
            />
          ) : null}
          {page.faqs.length ? (
            <div className="mt-12 max-w-[860px]">
              <h2 className="m-0 mb-4 font-display text-2xl font-bold">Frequently asked questions</h2>
              <FaqList items={page.faqs.map((f) => ({ q: f.question, a: f.answer }))} tone="card" />
            </div>
          ) : null}
          {page.internalLinks.length ? (
            <div className="mt-12">
              <h2 className="m-0 mb-3 font-display text-xl font-bold">Related links</h2>
              <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
                {page.internalLinks.map((l) => (
                  <li key={l.href + l.label}>
                    <Link
                      href={l.href}
                      className="rounded-full bg-lilac px-4 py-2 text-sm font-semibold no-underline"
                    >
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </section>
      <SiteFooter withCta={false} />
    </>
  );
}
