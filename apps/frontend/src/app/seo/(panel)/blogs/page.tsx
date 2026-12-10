'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { PageHead, Status, Table } from '@/components/admin/ui';
import { seoSend, useSeo } from '@/components/seo/useSeo';
import { ApiError } from '@/lib/api';

interface Blog {
  id: string;
  slug: string;
  title: string;
  status: 'draft' | 'published';
  updatedAt: string;
}

export default function SeoBlogs() {
  const router = useRouter();
  const { data, error, reload } = useSeo<{ data: Blog[] }>('/blogs');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  async function create() {
    setBusy(true);
    setFormError(null);
    try {
      const slug = `post-${Date.now()}`;
      const r = await seoSend<{ data: Blog }>('POST', '/blogs', {
        slug,
        title: 'Untitled post',
        excerpt: '',
        body: '',
        status: 'draft',
      });
      router.push(`/seo/blogs/${r.data.id}`);
    } catch (e) {
      setFormError(e instanceof ApiError ? e.message : 'Could not create post');
      setBusy(false);
    }
  }

  return (
    <>
      <PageHead
        title="Blogs"
        sub="Draft and publish articles on /blog."
        actions={
          <button className="btn btn-primary" disabled={busy} onClick={create}>
            {busy ? 'Creating…' : 'New post'}
          </button>
        }
      />
      {(error || formError) && <p className="field-error mb-4">{error || formError}</p>}
      <Table head={['Title', 'Slug', 'Status', 'Updated', '']}>
        {(data?.data ?? []).map((b) => (
          <tr key={b.id}>
            <td className="px-4 py-3 font-semibold text-ink">{b.title}</td>
            <td className="px-4 py-3 text-muted">/blog/{b.slug}</td>
            <td className="px-4 py-3">
              <Status value={b.status} />
            </td>
            <td className="px-4 py-3 text-muted">
              {new Date(b.updatedAt).toLocaleString('en-IN', {
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </td>
            <td className="px-4 py-3 text-right">
              <Link href={`/seo/blogs/${b.id}`} className="font-semibold text-indigo">
                Edit
              </Link>
            </td>
          </tr>
        ))}
      </Table>
      {data && data.data.length === 0 && (
        <p className="mt-4 text-sm text-muted">
          No posts yet.{' '}
          <button className="font-semibold text-indigo" onClick={create}>
            Create the first one
          </button>
          .
        </p>
      )}
      {data && (
        <button type="button" className="mt-4 text-sm font-semibold text-indigo" onClick={reload}>
          Refresh
        </button>
      )}
    </>
  );
}
