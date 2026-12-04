'use client';

import Link from 'next/link';
import { PageHead, Panel, Table } from '@/components/admin/ui';
import { api } from '@/lib/api';
import { SITE } from '@/lib/site';
import { useEffect, useState } from 'react';

interface Row {
  path: string;
  heading: string;
  updatedAt: string;
}

export default function SitemapManagerPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ data: Row[] }>('/seo-landings')
      .then((r) => setRows(r.data))
      .catch(() => setError('Could not load published landing URLs'));
  }, []);

  return (
    <>
      <PageHead
        title="Sitemap management"
        sub="Published, indexable landing pages included in /sitemap.xml."
        actions={
          <Link href={`${SITE.url}/sitemap.xml`} target="_blank" className="btn btn-ghost">
            Open sitemap.xml
          </Link>
        }
      />
      {error && <p className="field-error mb-4">{error}</p>}
      <Panel className="mb-4">
        <p className="text-sm text-muted">
          Drafts and noindex pages are excluded. Marketing routes and blogs are also listed by the Next.js
          sitemap generator.
        </p>
      </Panel>
      {!rows.length ? (
        <Panel>
          <p className="text-muted">No published landing pages yet.</p>
        </Panel>
      ) : (
        <Table head={['URL', 'Heading', 'Last updated']}>
          {rows.map((r) => (
            <tr key={r.path}>
              <td className="px-4 py-3 font-mono text-sm">
                <Link href={`/${r.path}`} className="text-indigo">
                  /{r.path}
                </Link>
              </td>
              <td className="px-4 py-3">{r.heading}</td>
              <td className="px-4 py-3 text-xs text-muted">
                {new Date(r.updatedAt).toLocaleString('en-IN')}
              </td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}
