'use client';

import { useEffect, useState } from 'react';
import { PageHead, Panel, Table } from '@/components/admin/ui';
import { seoSend, useSeo } from '@/components/seo/useSeo';
import { ApiError, api } from '@/lib/api';

interface Loc {
  id: string;
  name: string;
  slug: string;
  type: string;
  parentId: string | null;
}

export default function SeoLocationsPage() {
  const { data: states, error, reload } = useSeo<{ data: Loc[] }>('/locations/states');
  const [stateId, setStateId] = useState('');
  const [cities, setCities] = useState<Loc[]>([]);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [mode, setMode] = useState<'state' | 'city'>('state');
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!stateId) return;
    let live = true;
    api<{ data: Loc[] }>(`/seo/locations/cities/${stateId}`)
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

  async function create() {
    setMsg(null);
    try {
      await seoSend('POST', '/locations', {
        type: mode,
        parentId: mode === 'city' ? stateId : null,
        name,
        slug,
      });
      setName('');
      setSlug('');
      reload();
      if (mode === 'city' && stateId) {
        const r = await api<{ data: Loc[] }>(`/seo/locations/cities/${stateId}`);
        setCities(r.data);
      }
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : 'Could not create');
    }
  }

  return (
    <>
      <PageHead title="Locations" sub="States and cities for location landing pages." />
      {(error || msg) && <p className="field-error mb-4">{msg || error}</p>}
      <Panel className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <label className="field-label">
          Type
          <select
            className="field-input"
            value={mode}
            onChange={(e) => setMode(e.target.value as 'state' | 'city')}
          >
            <option value="state">State</option>
            <option value="city">City</option>
          </select>
        </label>
        {mode === 'city' ? (
          <label className="field-label">
            Parent state
            <select className="field-input" value={stateId} onChange={(e) => setStateId(e.target.value)}>
              <option value="">Select</option>
              {(states?.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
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
            Add
          </button>
        </div>
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        <div>
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-muted">States</h2>
          <Table head={['Name', 'Slug']}>
            {(states?.data ?? []).map((s) => (
              <tr key={s.id} className="cursor-pointer hover:bg-surface" onClick={() => setStateId(s.id)}>
                <td className="px-4 py-3 font-semibold">{s.name}</td>
                <td className="px-4 py-3 font-mono text-sm">{s.slug}</td>
              </tr>
            ))}
          </Table>
        </div>
        <div>
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-muted">
            Cities {stateId ? '' : '(select a state)'}
          </h2>
          <Table head={['Name', 'Slug']}>
            {visibleCities.map((c) => (
              <tr key={c.id}>
                <td className="px-4 py-3 font-semibold">{c.name}</td>
                <td className="px-4 py-3 font-mono text-sm">{c.slug}</td>
              </tr>
            ))}
          </Table>
        </div>
      </div>
    </>
  );
}
