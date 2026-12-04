import type { Metadata } from 'next';
import { LegalDraftNotice, ProsePage } from '@/components/layout/ProsePage';
import { getPageContent } from '@/lib/page-content';
import { markdownToHtml } from '@/lib/markdown';
import { resolvePageMetadata } from '@/lib/page-seo';

export const revalidate = 60;

const FALLBACK_DESC = 'Terms for using the DeepFinServ website and loan comparison service.';

export async function generateMetadata(): Promise<Metadata> {
  const content = await getPageContent('/terms');
  return resolvePageMetadata({
    title: content.seo.metaTitle || 'Terms of Use',
    description: content.seo.metaDescription || FALLBACK_DESC,
    path: '/terms',
    noindex: content.seo.noindex,
  });
}

export default async function TermsPage() {
  const content = await getPageContent('/terms');
  const title = content.onPage.h1 || 'Terms of use';
  const intro = content.onPage.intro || FALLBACK_DESC;
  const bodyHtml = content.sections.body ? markdownToHtml(content.sections.body) : undefined;
  return (
    <ProsePage title={title} intro={intro} path="/terms" bodyHtml={bodyHtml}>
      <LegalDraftNotice />
      <h2>Our role</h2>
      <p>
        DeepFinServ is a Direct Selling Agent. We do not lend. Lenders decide on every application under their
        own policies.
      </p>
      <h2>Offers shown</h2>
      <p>
        Offers are indicative and based on the details you give. Final terms are in the lender&apos;s sanction
        letter and Key Fact Statement.
      </p>
      <h2>No fees</h2>
      <p>We do not charge borrowers. Do not pay anyone who asks for money in the name of DeepFinServ.</p>
    </ProsePage>
  );
}
