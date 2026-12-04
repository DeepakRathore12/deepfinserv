'use client';

import { PageHead, Panel } from '@/components/admin/ui';
import { useSeo } from '@/components/seo/useSeo';

interface Summary {
  landingsPublished: number;
  indexedNote: string;
}

export default function SeoAnalyticsPage() {
  const { data } = useSeo<Summary>('/summary');

  return (
    <>
      <PageHead
        title="SEO analytics"
        sub="Connect Search Console and GA4 to show real performance. No fabricated metrics."
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Panel>
          <p className="text-sm text-muted">Published landings</p>
          <p className="mt-1 text-3xl font-extrabold">{data?.landingsPublished ?? '—'}</p>
        </Panel>
        <Panel>
          <p className="text-sm text-muted">Search Console</p>
          <p className="mt-1 text-lg font-bold text-muted">Not connected</p>
          <p className="mt-1 text-sm text-muted">{data?.indexedNote}</p>
        </Panel>
        <Panel>
          <p className="text-sm text-muted">GA4 organic</p>
          <p className="mt-1 text-lg font-bold text-muted">Not connected</p>
          <p className="mt-1 text-sm text-muted">Set NEXT_PUBLIC_GTM_ID and link GA4 in Tag Manager.</p>
        </Panel>
      </div>
      <Panel className="mt-4">
        <h2 className="m-0 text-base font-bold">Integration plan</h2>
        <ul className="mt-2 list-disc pl-5 text-sm text-muted">
          <li>Google Search Console API — impressions, clicks, CTR, average position</li>
          <li>Indexing status — only after verified GSC URL inspection (never inferred from sitemap)</li>
          <li>GA4 Data API — organic sessions and landing-page performance</li>
        </ul>
      </Panel>
    </>
  );
}
