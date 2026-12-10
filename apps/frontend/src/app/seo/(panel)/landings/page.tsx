'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PageHead, Panel, Status, Table } from '@/components/admin/ui';
import { seoDelete, seoSend, useSeo } from '@/components/seo/useSeo';
import { ApiError, api } from '@/lib/api';

interface Product {
  id: string;
  name: string;
}
interface Location {
  id: string;
  name: string;
}
interface Landing {
  id: string;
  heading: string;
  path: string;
  status: string;
  metaTitle: string | null;
  productName?: string;
  stateName?: string | null;
  cityName?: string | null;
  updatedAt: string;
}

interface ListRes {
  data: Landing[];
  page: number;
  pageSize: number;
  total: number;
}

export default function LandingsListPage() {
  const router = useRouter();
  const { data: products } = useSeo<{ data: Product[] }>('/products');
  const { data: states } = useSeo<{ data: Location[] }>('/locations/states');

  const [productId, setProductId] = useState('');
  const [stateId, setStateId] = useState('');
  const [cityId, setCityId] = useState('');
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [cities, setCities] = useState<Location[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const query = useMemo(() => {
    const p = new URLSearchParams();
    p.set('page', String(page));
    p.set('pageSize', '20');
    if (productId) p.set('productId', productId);
    if (stateId) p.set('stateId', stateId);
    if (cityId) p.set('cityId', cityId);
    if (status !== 'all') p.set('status', status);
    if (search.trim()) p.set('search', search.trim());
    return `/landings?${p.toString()}`;
  }, [page, productId, stateId, cityId, status, search]);

  const { data, error: loadError, reload } = useSeo<ListRes>(query);

  useEffect(() => {
    if (!stateId) return;
    let live = true;
    api<{ data: Location[] }>(`/seo/locations/cities/${stateId}`)
      .then((r) => {
        if (live) setCities(r.data);
      })
      .catch(() => {
        if (live) setCities([]);
      });
    return () => {
      live = false;
    };
  }, [stateId]);

  const visibleCities = stateId ? cities : [];

  function resetFilters() {
    setProductId('');
    setStateId('');
    setCityId('');
    setStatus('all');
    setSearch('');
    setPage(1);
  }

  async function bulk(action: 'publish' | 'unpublish' | 'archive' | 'delete') {
    if (!selected.length) return;
    if (action === 'delete' && !confirm(`Delete ${selected.length} page(s)? This cannot be undone.`)) return;
    setBusy(true);
    setError(null);
    try {
      await seoSend('POST', '/landings/bulk', { ids: selected, action });
      setSelected([]);
      reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Bulk action failed');
    } finally {
      setBusy(false);
    }
  }

  async function setStatusOne(id: string, next: 'published' | 'draft') {
    setBusy(true);
    setError(null);
    try {
      await seoSend('PATCH', `/landings/${id}/status`, { status: next });
      reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not update status');
    } finally {
      setBusy(false);
    }
  }

  async function duplicate(id: string) {
    setBusy(true);
    try {
      const res = await seoSend<{ data: { id: string } }>('POST', `/landings/${id}/duplicate`, {});
      router.push(`/seo/landings/${res.data.id}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Duplicate failed');
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (!confirm('Delete this landing page?')) return;
    setBusy(true);
    try {
      await seoDelete(`/landings/${id}`);
      reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Delete failed');
    } finally {
      setBusy(false);
    }
  }

  const rows = data?.data ?? [];
  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / (data?.pageSize ?? 20)));

  return (
    <>
      <PageHead
        title="SEO landing pages"
        sub="Product and location pages with draft / publish workflow."
        actions={
          <Link href="/seo/landings/new" className="btn btn-primary">
            Create page
          </Link>
        }
      />
      {(error || loadError) && <p className="field-error mb-4">{error || loadError}</p>}

      <Panel className="mb-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="field-label">
            Product
            <select
              className="field-input"
              value={productId}
              onChange={(e) => {
                setProductId(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All</option>
              {(products?.data ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label">
            State
            <select
              className="field-input"
              value={stateId}
              onChange={(e) => {
                setStateId(e.target.value);
                setCityId('');
                setCities([]);
                setPage(1);
              }}
            >
              <option value="">All</option>
              {(states?.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label">
            City
            <select
              className="field-input"
              value={cityId}
              onChange={(e) => {
                setCityId(e.target.value);
                setPage(1);
              }}
              disabled={!stateId}
            >
              <option value="">All</option>
              {visibleCities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Status
            <select
              className="field-input"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">All</option>
              <option value="draft">Draft</option>
              <option value="published">Published</option>
              <option value="archived">Archived</option>
            </select>
          </label>
          <label className="field-label">
            Search
            <input
              className="field-input"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Heading or slug"
            />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className="btn btn-ghost" onClick={resetFilters}>
            Reset filters
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={!selected.length || busy}
            onClick={() => bulk('publish')}
          >
            Publish selected
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={!selected.length || busy}
            onClick={() => bulk('unpublish')}
          >
            Unpublish
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={!selected.length || busy}
            onClick={() => bulk('delete')}
          >
            Delete selected
          </button>
        </div>
      </Panel>

      {!rows.length ? (
        <Panel>
          <p className="text-muted">No landing pages match these filters.</p>
          <Link href="/seo/landings/new" className="btn btn-primary mt-4 inline-flex">
            Create the first page
          </Link>
        </Panel>
      ) : (
        <Table
          head={[
            '',
            'Product',
            'State',
            'City',
            'Heading',
            'Slug',
            'Meta title',
            'Status',
            'Updated',
            'Actions',
          ]}
        >
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="px-4 py-3">
                <input
                  type="checkbox"
                  checked={selected.includes(r.id)}
                  onChange={(e) =>
                    setSelected((s) => (e.target.checked ? [...s, r.id] : s.filter((x) => x !== r.id)))
                  }
                />
              </td>
              <td className="px-4 py-3">{r.productName ?? '—'}</td>
              <td className="px-4 py-3">{r.stateName ?? '—'}</td>
              <td className="px-4 py-3">{r.cityName ?? '—'}</td>
              <td className="px-4 py-3 font-semibold text-ink">{r.heading}</td>
              <td className="px-4 py-3 font-mono text-xs">/{r.path}</td>
              <td className="px-4 py-3 max-w-[180px] truncate">{r.metaTitle ?? '—'}</td>
              <td className="px-4 py-3">
                <Status value={r.status} />
              </td>
              <td className="px-4 py-3 text-xs text-muted">
                {new Date(r.updatedAt).toLocaleString('en-IN')}
              </td>
              <td className="px-4 py-3">
                <div className="flex flex-wrap gap-2 text-sm">
                  <Link href={`/${r.path}`} target="_blank" className="font-semibold text-indigo">
                    View
                  </Link>
                  <Link href={`/seo/landings/${r.id}`} className="font-semibold text-indigo">
                    Edit
                  </Link>
                  <button
                    type="button"
                    className="font-semibold text-indigo"
                    disabled={busy}
                    onClick={() => duplicate(r.id)}
                  >
                    Duplicate
                  </button>
                  {r.status === 'published' ? (
                    <button
                      type="button"
                      className="font-semibold text-indigo"
                      disabled={busy}
                      onClick={() => setStatusOne(r.id, 'draft')}
                    >
                      Unpublish
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="font-semibold text-indigo"
                      disabled={busy}
                      onClick={() => setStatusOne(r.id, 'published')}
                    >
                      Publish
                    </button>
                  )}
                  <button
                    type="button"
                    className="font-semibold text-danger"
                    disabled={busy}
                    onClick={() => remove(r.id)}
                  >
                    Delete
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </Table>
      )}

      <div className="mt-4 flex items-center justify-between text-sm">
        <span className="text-muted">{data?.total ?? 0} pages</span>
        <div className="flex gap-2">
          <button
            type="button"
            className="btn btn-ghost"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            Previous
          </button>
          <span className="px-2 py-2 font-semibold">
            {page} / {totalPages}
          </span>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
        </div>
      </div>
    </>
  );
}
