import type { Metadata } from 'next';
import { ContactShell } from '@/components/contact/ContactShell';
import { CallbackForm } from '@/components/contact/CallbackForm';
import { JsonLd } from '@/components/ui/JsonLd';
import { getPageContent } from '@/lib/page-content';
import { resolvePageMetadata } from '@/lib/page-seo';
import { breadcrumbLd, webPageLd } from '@/lib/seo';

export const revalidate = 60;

const FALLBACK_TITLE = 'Request a Callback from a Loan Expert';
const FALLBACK_DESC =
  'Ask a DeepFinCorp loan expert to call you at a time that suits you. Free, with no obligation.';

export async function generateMetadata(): Promise<Metadata> {
  const content = await getPageContent('/contact');
  return resolvePageMetadata({
    title: content.seo.metaTitle || FALLBACK_TITLE,
    description: content.seo.metaDescription || FALLBACK_DESC,
    path: '/contact',
    noindex: content.seo.noindex,
  });
}

export default async function Page() {
  const content = await getPageContent('/contact');
  const title = content.onPage.h1 || FALLBACK_TITLE;
  const intro = content.onPage.intro || FALLBACK_DESC;
  return (
    <>
      <JsonLd
        data={[
          webPageLd(title, '/contact', intro),
          breadcrumbLd([
            { name: 'Home', path: '/' },
            { name: title, path: '/contact' },
          ]),
        ]}
      />
      <ContactShell active="/contact" title={title} intro={intro}>
        <CallbackForm />
      </ContactShell>
    </>
  );
}
