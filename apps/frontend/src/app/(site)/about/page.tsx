import type { Metadata } from 'next';
import Link from 'next/link';
import { ProsePage } from '@/components/layout/ProsePage';
import { getPageContent } from '@/lib/page-content';
import { markdownToHtml } from '@/lib/markdown';
import { resolvePageMetadata } from '@/lib/page-seo';

export const revalidate = 60;

const FALLBACK_DESC =
  'DeepFinCorp is a loan distributor helping borrowers compare and apply for loans from RBI-regulated banks and NBFCs, free of charge.';

export async function generateMetadata(): Promise<Metadata> {
  const content = await getPageContent('/about');
  return resolvePageMetadata({
    title: content.seo.metaTitle || 'About DeepFinCorp',
    description: content.seo.metaDescription || FALLBACK_DESC,
    path: '/about',
    noindex: content.seo.noindex,
  });
}

export default async function AboutPage() {
  const content = await getPageContent('/about');
  const title = content.onPage.h1 || 'About DeepFinCorp';
  const intro = content.onPage.intro || FALLBACK_DESC;
  const bodyHtml = content.sections.body ? markdownToHtml(content.sections.body) : undefined;
  return (
    <ProsePage title={title} intro={intro} path="/about" bodyHtml={bodyHtml}>
      <h2>What we do</h2>
      <p>
        DeepFinCorp is a Direct Selling Agent (DSA). We help you compare and apply for loans and credit cards
        from banks, NBFCs and housing finance companies, then a DeepFinCorp loan expert takes your application
        to the lender and follows it up until disbursal.
      </p>
      <h2>How we are paid</h2>
      <p>
        Our service is free for borrowers. Lenders pay us a commission when a loan we arranged is disbursed.
        We never ask you for money to approve a loan.
      </p>
      <h2>Who lends</h2>
      <p>
        Every loan is sanctioned and disbursed by a regulated lender under its own credit policy. See the full
        list on our <Link href="/lending-partners">lending partners</Link> page.
      </p>
    </ProsePage>
  );
}
