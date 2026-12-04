'use client';

import { PageHead, Panel } from '@/components/admin/ui';
import { SITE } from '@/lib/site';

export default function SeoSettingsPage() {
  return (
    <>
      <PageHead title="SEO settings" sub="Site-level SEO configuration for DeepFinServ." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel>
          <h2 className="m-0 text-base font-bold">Public site</h2>
          <dl className="mt-3 space-y-2 text-sm">
            <div>
              <dt className="text-muted">Site URL</dt>
              <dd className="m-0 font-semibold">{SITE.url}</dd>
            </div>
            <div>
              <dt className="text-muted">Indexing flag</dt>
              <dd className="m-0 font-semibold">
                {process.env.NEXT_PUBLIC_ALLOW_INDEXING === 'false'
                  ? 'Blocked (staging)'
                  : 'Allowed when true/unset'}
              </dd>
            </div>
          </dl>
        </Panel>
        <Panel>
          <h2 className="m-0 text-base font-bold">Landing URL pattern</h2>
          <p className="mt-2 text-sm text-muted">
            <code>/{'{product}'}</code>,{' '}
            <code>
              /{'{product}'}/{'{state}'}
            </code>
            ,{' '}
            <code>
              /{'{product}'}/{'{state}'}/{'{city}'}
            </code>
          </p>
          <p className="mt-2 text-sm text-muted">
            Catalogue application pages remain under <code>/loans/{'{product}'}</code>.
          </p>
        </Panel>
      </div>
    </>
  );
}
