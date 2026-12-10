import type { Metadata } from 'next';
import { ContactShell } from '@/components/contact/ContactShell';
import { GrievanceForm } from '@/components/contact/GrievanceForm';
import { JsonLd } from '@/components/ui/JsonLd';
import { getPageContent } from '@/lib/page-content';
import { resolvePageMetadata } from '@/lib/page-seo';
import { breadcrumbLd, webPageLd } from '@/lib/seo';

export const revalidate = 60;

const FALLBACK_TITLE = 'Grievance Redressal';
const FALLBACK_DESC =
  'Raise a complaint with DeepFinCorp. We acknowledge within 24 hours and aim to resolve within 7 working days.';

export async function generateMetadata(): Promise<Metadata> {
  const content = await getPageContent('/grievance');
  return resolvePageMetadata({
    title: content.seo.metaTitle || FALLBACK_TITLE,
    description: content.seo.metaDescription || FALLBACK_DESC,
    path: '/grievance',
    noindex: content.seo.noindex,
  });
}

export default async function Page() {
  const content = await getPageContent('/grievance');
  const title = content.onPage.h1 || FALLBACK_TITLE;
  const intro = content.onPage.intro || FALLBACK_DESC;
  return (
    <>
      <JsonLd
        data={[
          webPageLd(title, '/grievance', intro),
          breadcrumbLd([
            { name: 'Home', path: '/' },
            { name: title, path: '/grievance' },
          ]),
        ]}
      />
      <ContactShell active="/grievance" title={title} intro={intro}>
        <GrievanceForm />
      </ContactShell>
    </>
  );
}
