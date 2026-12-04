import type { Metadata } from 'next';
import { ProductGrid } from '@/components/home/ProductGrid';
import { LenderTypes } from '@/components/home/LenderTypes';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { JsonLd } from '@/components/ui/JsonLd';
import { getPageContent } from '@/lib/page-content';
import { getStartingRates } from '@/lib/products';
import { resolvePageMetadata } from '@/lib/page-seo';
import { breadcrumbLd, webPageLd } from '@/lib/seo';

export const revalidate = 60;

const FALLBACK_DESC =
  'Compare personal, home, business, property, education and car loans, balance transfers and credit cards from banks and NBFCs.';

export async function generateMetadata(): Promise<Metadata> {
  const content = await getPageContent('/loans');
  return resolvePageMetadata({
    title: content.seo.metaTitle || 'All Loans and Credit Cards',
    description: content.seo.metaDescription || FALLBACK_DESC,
    path: '/loans',
    noindex: content.seo.noindex,
  });
}

export default async function LoansPage() {
  const [rates, content] = await Promise.all([getStartingRates(), getPageContent('/loans')]);
  const h1 = content.onPage.h1 || 'All Loans and Credit Cards';
  const intro = content.onPage.intro || FALLBACK_DESC;
  return (
    <>
      <JsonLd
        data={[
          webPageLd(h1, '/loans', intro),
          breadcrumbLd([
            { name: 'Home', path: '/' },
            { name: 'Loans', path: '/loans' },
          ]),
        ]}
      />
      <ProductGrid rates={rates} headingLevel="h1" title={h1} intro={intro} />
      <LenderTypes />
      <SiteFooter />
    </>
  );
}
