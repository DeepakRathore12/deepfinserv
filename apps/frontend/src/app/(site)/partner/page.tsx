import type { Metadata } from 'next';
import { ContactShell } from '@/components/contact/ContactShell';
import { PartnerForm } from '@/components/contact/PartnerForm';
import { JsonLd } from '@/components/ui/JsonLd';
import { getPageContent } from '@/lib/page-content';
import { resolvePageMetadata } from '@/lib/page-seo';
import { breadcrumbLd, webPageLd } from '@/lib/seo';

export const revalidate = 60;

const FALLBACK_TITLE = 'Become a DeepFinServ Partner';
const FALLBACK_DESC =
  'Chartered accountants, agents, brokers and dealers: refer loan customers and earn a payout on every disbursal.';

export async function generateMetadata(): Promise<Metadata> {
  const content = await getPageContent('/partner');
  return resolvePageMetadata({
    title: content.seo.metaTitle || FALLBACK_TITLE,
    description: content.seo.metaDescription || FALLBACK_DESC,
    path: '/partner',
    noindex: content.seo.noindex,
  });
}

export default async function Page() {
  const content = await getPageContent('/partner');
  const title = content.onPage.h1 || FALLBACK_TITLE;
  const intro = content.onPage.intro || FALLBACK_DESC;
  return (
    <>
      <JsonLd
        data={[
          webPageLd(title, '/partner', intro),
          breadcrumbLd([
            { name: 'Home', path: '/' },
            { name: title, path: '/partner' },
          ]),
        ]}
      />
      <ContactShell active="/partner" title={title} intro={intro}>
        <PartnerForm />
      </ContactShell>
    </>
  );
}
