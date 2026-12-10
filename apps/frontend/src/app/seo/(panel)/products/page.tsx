'use client';

import { useState } from 'react';
import { PageHead, Panel, Table } from '@/components/admin/ui';
import { seoDelete, seoSend, useSeo } from '@/components/seo/useSeo';
import { ApiError } from '@/lib/api';

interface Product {
  id: string;
  slug: string;
  name: string;
  active: boolean;
}

export default function SeoProductsPage() {
  const { data, error, reload } = useSeo<{ data: Product[] }>('/products');
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  async function create() {
    setMsg(null);
    try {
      await seoSend('POST', '/products', { name, slug, active: true });
      setName('');
      setSlug('');
      reload();
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : 'Could not create');
    }
  }

  async function toggle(p: Product) {
    try {
      await seoSend('PUT', `/products/${p.id}`, { name: p.name, slug: p.slug, active: !p.active });
      reload();
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : 'Update failed');
    }
  }

  async function remove(id: string) {
    if (!confirm('Delete this product?')) return;
    try {
      await seoDelete(`/products/${id}`);
      reload();
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : 'Delete failed');
    }
  }

  return (
    <>
      <PageHead title="SEO products" sub="Products available for landing pages." />
      {(error || msg) && <p className="field-error mb-4">{msg || error}</p>}
      <Panel className="mb-4 grid gap-3 sm:grid-cols-3">
        <label className="field-label">
          Name
          <input className="field-input" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field-label">
          Slug
          <input className="field-input font-mono" value={slug} onChange={(e) => setSlug(e.target.value)} />
        </label>
        <div className="flex items-end">
          <button type="button" className="btn btn-primary" onClick={create}>
            Add product
          </button>
        </div>
      </Panel>
      <Table head={['Name', 'Slug', 'Active', 'Actions']}>
        {(data?.data ?? []).map((p) => (
          <tr key={p.id}>
            <td className="px-4 py-3 font-semibold">{p.name}</td>
            <td className="px-4 py-3 font-mono text-sm">{p.slug}</td>
            <td className="px-4 py-3">{p.active ? 'Yes' : 'No'}</td>
            <td className="px-4 py-3">
              <button type="button" className="mr-3 font-semibold text-indigo" onClick={() => toggle(p)}>
                {p.active ? 'Deactivate' : 'Activate'}
              </button>
              <button type="button" className="font-semibold text-danger" onClick={() => remove(p.id)}>
                Delete
              </button>
            </td>
          </tr>
        ))}
      </Table>
    </>
  );
}
