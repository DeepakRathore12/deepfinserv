'use client';

import Link from 'next/link';
import { PageHead, Table } from '@/components/admin/ui';
import { useSeo } from '@/components/seo/useSeo';

interface PageRow {
  path: string;
  metaTitle: string | null;
  metaDescription: string | null;
  h1: string;
  dirty: boolean;
  publishedAt: string | null;
  updatedAt: string;
}

export default function SeoPagesList() {
  const { data, error, reload } = useSeo<{ data: PageRow[] }>('/pages');

  return (
    <>
      <PageHead
        title="Page content"
        sub="Edit SEO fields and on-page copy. Save a draft, then publish for the live site."
      />
      {error && <p className="field-error mb-4">{error}</p>}
      <Table head={['Path', 'H1', 'Meta title', 'Status', '']}>
        {(data?.data ?? []).map((p) => (
          <tr key={p.path}>
            <td className="px-4 py-3 font-mono text-sm font-semibold text-ink">{p.path}</td>
            <td className="max-w-[220px] truncate px-4 py-3 text-sm text-muted">{p.h1 || '—'}</td>
            <td className="max-w-[220px] truncate px-4 py-3 text-sm text-muted">{p.metaTitle || '—'}</td>
            <td className="px-4 py-3">
              <span
                className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${p.dirty ? 'bg-cream text-marigold-deep' : 'bg-mint text-green'}`}
              >
                {p.dirty ? 'Draft dirty' : 'Published'}
              </span>
            </td>
            <td className="px-4 py-3 text-right">
              <Link
                href={`/seo/pages/edit?path=${encodeURIComponent(p.path)}`}
                className="font-semibold text-indigo"
              >
                Edit
              </Link>
            </td>
          </tr>
        ))}
      </Table>
      {data && (
        <button type="button" className="mt-4 text-sm font-semibold text-indigo" onClick={reload}>
          Refresh
        </button>
      )}
    </>
  );
}
