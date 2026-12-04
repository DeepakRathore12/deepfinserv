'use client';

import { PageHead, Panel } from '@/components/admin/ui';

export default function MediaLibraryPage() {
  return (
    <>
      <PageHead
        title="Media library"
        sub="Store image URLs on landing pages for now. Full file DAM can be added later."
      />
      <Panel>
        <p className="text-sm text-muted">
          v1 stores featured and Open Graph images as HTTPS URLs on each landing page (see Extra / SEO tabs).
          Uploads reuse the same size and type rules as lender logos when an upload endpoint is enabled.
        </p>
        <p className="mt-3 text-sm font-semibold text-ink">Recommended</p>
        <ul className="mt-1 list-disc pl-5 text-sm text-muted">
          <li>OG images about 1200×630</li>
          <li>HTTPS only</li>
          <li>Descriptive alt text on featured images</li>
        </ul>
      </Panel>
    </>
  );
}
