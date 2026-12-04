import type { Metadata } from 'next';
import { Hero } from '@/components/home/Hero';
import { OfferBanners } from '@/components/home/OfferBanners';
import { ProductGrid } from '@/components/home/ProductGrid';
import { Process } from '@/components/home/Process';
import { CalculatorTeaser } from '@/components/home/CalculatorTeaser';
import { LenderTypes } from '@/components/home/LenderTypes';
import { PartnerBanks } from '@/components/home/PartnerBanks';
import { HomeFaq } from '@/components/home/HomeFaq';
import { MostSearched } from '@/components/home/MostSearched';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { JsonLd } from '@/components/ui/JsonLd';
import { getPageContent } from '@/lib/page-content';
import { getStartingRates } from '@/lib/products';
import { resolvePageMetadata } from '@/lib/page-seo';
import { organizationLd, webPageLd, websiteLd } from '@/lib/seo';
import { SITE } from '@/lib/site';

export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  const content = await getPageContent('/');
  const base = await resolvePageMetadata({
    title: content.seo.metaTitle || 'DeepFinServ: Get Loans from Top Banks and NBFCs',
    description: content.seo.metaDescription || SITE.description,
    path: '/',
    noindex: content.seo.noindex,
  });
  const title =
    typeof base.title === 'string'
      ? base.title
      : content.seo.metaTitle || 'DeepFinServ: Get Loans from Top Banks and NBFCs';
  return { ...base, title: { absolute: title } };
}

export default async function HomePage() {
  const [rates, content] = await Promise.all([getStartingRates(), getPageContent('/')]);
  const description = content.onPage.intro || SITE.description;
  return (
    <>
      <JsonLd
        data={[
          organizationLd(),
          websiteLd(),
          webPageLd(content.onPage.h1 || 'DeepFinServ', '/', description),
        ]}
      />
      <Hero content={content} />
      <PartnerBanks />
      <OfferBanners btRate={rates['balance-transfer']} />
      <ProductGrid rates={rates} />
      <Process title={content.sections.processTitle} cta={content.sections.processCta} />
      {/* <CreditTeaser /> -- Disabled credit score check */}
      <CalculatorTeaser />
      <LenderTypes />
      <HomeFaq content={content} />
      <MostSearched />
      <SiteFooter />
    </>
  );
}
