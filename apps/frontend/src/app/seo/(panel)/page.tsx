'use client';

import Link from 'next/link';
import { PageHead, Panel, Status } from '@/components/admin/ui';
import { useSeo } from '@/components/seo/useSeo';

interface Summary {
  blogsPublished: number;
  blogsDraft: number;
  pageSeoCount: number;
  landingsTotal: number;
  landingsPublished: number;
  landingsDraft: number;
  landingsPending: number;
  landingsArchived: number;
  productsActive: number;
  locationsTotal: number;
  indexedPages: number | null;
  indexedNote: string;
  recentlyUpdated: {
    id: string;
    heading: string;
    path: string;
    status: string;
    productName?: string;
    updatedAt: string;
  }[];
}

export default function SeoOverview() {
  const { data, error } = useSeo<Summary>('/summary');

  return (
    <>
      <PageHead
        title="SEO dashboard"
        sub="Landing pages, marketing copy and blogs for DeepFinCorp."
        actions={
          <Link href="/seo/landings/new" className="btn btn-primary">
            Create SEO page
          </Link>
        }
      />
      {error && <p className="field-error mb-4">{error}</p>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Total landing pages" value={data?.landingsTotal} />
        <Stat label="Published" value={data?.landingsPublished} />
        <Stat label="Drafts / pending" value={data?.landingsDraft} />
        <Stat label="Archived" value={data?.landingsArchived} />
        <Stat label="Active products" value={data?.productsActive} />
        <Stat label="Locations" value={data?.locationsTotal} />
        <Stat label="Marketing SEO rows" value={data?.pageSeoCount} />
        <Stat label="Published blogs" value={data?.blogsPublished} />
      </div>
      <Panel className="mt-4">
        <p className="text-sm font-bold text-ink">Indexed pages</p>
        <p className="mt-1 text-2xl font-extrabold text-muted">
          {data?.indexedPages == null ? 'Not connected' : data.indexedPages}
        </p>
        <p className="mt-1 text-sm text-muted">{data?.indexedNote}</p>
      </Panel>
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Panel>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="m-0 text-base font-bold text-ink">Recently updated</h2>
            <Link href="/seo/landings" className="text-sm font-semibold text-indigo">
              View all
            </Link>
          </div>
          {!data?.recentlyUpdated?.length ? (
            <p className="text-sm text-muted">No landing pages yet.</p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {data.recentlyUpdated.map((r) => (
                <li
                  key={r.id}
                  className="flex items-center justify-between gap-3 rounded-xl bg-surface px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <Link
                      href={`/seo/landings/${r.id}`}
                      className="font-semibold text-ink no-underline hover:text-indigo"
                    >
                      {r.heading}
                    </Link>
                    <p className="m-0 truncate text-xs text-muted">/{r.path}</p>
                  </div>
                  <Status value={r.status} />
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel>
          <h2 className="m-0 mb-3 text-base font-bold text-ink">Quick links</h2>
          <div className="flex flex-wrap gap-2">
            <Link href="/seo/landings/new" className="btn btn-primary">
              New landing page
            </Link>
            <Link href="/seo/pages" className="btn btn-ghost">
              Marketing pages
            </Link>
            <Link href="/seo/blogs" className="btn btn-ghost">
              Blogs
            </Link>
            <Link href="/seo/sitemap" className="btn btn-ghost">
              Sitemap
            </Link>
          </div>
        </Panel>
      </div>
    </>
  );
}

function Stat({ label, value }: { label: string; value?: number }) {
  return (
    <Panel>
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-3xl font-extrabold text-ink">{value ?? '—'}</p>
    </Panel>
  );
}
