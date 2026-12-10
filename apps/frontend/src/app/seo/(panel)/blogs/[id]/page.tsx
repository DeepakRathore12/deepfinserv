'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { PageHead, Panel } from '@/components/admin/ui';
import { seoDelete, seoSend, useSeo } from '@/components/seo/useSeo';
import { ApiError } from '@/lib/api';

interface Blog {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  body: string;
  coverUrl: string | null;
  status: 'draft' | 'published';
  metaTitle: string | null;
  metaDescription: string | null;
  ogImage: string | null;
}

type Form = {
  slug: string;
  title: string;
  excerpt: string;
  body: string;
  coverUrl: string;
  metaTitle: string;
  metaDescription: string;
  ogImage: string;
  status: 'draft' | 'published';
};

function toForm(b: Blog): Form {
  return {
    slug: b.slug,
    title: b.title,
    excerpt: b.excerpt ?? '',
    body: b.body ?? '',
    coverUrl: b.coverUrl ?? '',
    metaTitle: b.metaTitle ?? '',
    metaDescription: b.metaDescription ?? '',
    ogImage: b.ogImage ?? '',
    status: b.status,
  };
}

export default function SeoBlogEditor() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data, error } = useSeo<{ data: Blog }>(id ? `/blogs/${id}` : null);
  const [draft, setDraft] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const form = draft ?? (data?.data ? toForm(data.data) : null);

  function set<K extends keyof Form>(key: K, value: Form[K]) {
    setDraft((prev) => {
      const base = prev ?? (data?.data ? toForm(data.data) : null);
      return base ? { ...base, [key]: value } : null;
    });
  }

  async function save() {
    if (!form) return;
    setBusy(true);
    setMsg(null);
    try {
      await seoSend('PUT', `/blogs/${id}`, {
        slug: form.slug,
        title: form.title,
        excerpt: form.excerpt,
        body: form.body,
        coverUrl: form.coverUrl || null,
        metaTitle: form.metaTitle || null,
        metaDescription: form.metaDescription || null,
        ogImage: form.ogImage || null,
        status: form.status,
      });
      setMsg('Saved');
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirm('Delete this post permanently?')) return;
    setBusy(true);
    try {
      await seoDelete(`/blogs/${id}`);
      router.replace('/seo/blogs');
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : 'Could not delete');
      setBusy(false);
    }
  }

  if (error) return <p className="field-error">{error}</p>;
  if (!form) return <p className="text-muted">Loading…</p>;

  return (
    <>
      <p className="mb-2 text-sm text-muted">
        <Link href="/seo/blogs" className="font-semibold text-indigo">
          Blogs
        </Link>
        {' / '}
        {form.slug}
      </p>
      <PageHead
        title="Edit blog post"
        actions={
          <div className="flex gap-2">
            <button className="btn btn-ghost" disabled={busy} onClick={remove}>
              Delete
            </button>
            <button className="btn btn-primary" disabled={busy} onClick={save}>
              {busy ? 'Saving…' : 'Save'}
            </button>
          </div>
        }
      />
      {msg && <p className={`mb-4 text-sm ${msg === 'Saved' ? 'text-green' : 'field-error'}`}>{msg}</p>}
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <Panel className="space-y-4">
          <Field label="Title">
            <input
              className="field-input"
              value={form.title}
              onChange={(e) => set('title', e.target.value)}
            />
          </Field>
          <Field label="Slug (URL)">
            <input className="field-input" value={form.slug} onChange={(e) => set('slug', e.target.value)} />
          </Field>
          <Field label="Excerpt">
            <textarea
              className="field-input min-h-20"
              value={form.excerpt}
              onChange={(e) => set('excerpt', e.target.value)}
            />
          </Field>
          <Field label="Body (Markdown)">
            <textarea
              className="field-input min-h-80 font-mono text-sm"
              value={form.body}
              onChange={(e) => set('body', e.target.value)}
            />
          </Field>
        </Panel>
        <div className="space-y-4">
          <Panel className="space-y-4">
            <Field label="Status">
              <select
                className="field-input"
                value={form.status}
                onChange={(e) => set('status', e.target.value as Form['status'])}
              >
                <option value="draft">Draft</option>
                <option value="published">Published</option>
              </select>
            </Field>
            <Field label="Cover image URL">
              <input
                className="field-input"
                value={form.coverUrl}
                onChange={(e) => set('coverUrl', e.target.value)}
                placeholder="https://…"
              />
            </Field>
          </Panel>
          <Panel className="space-y-4">
            <p className="text-sm font-bold text-ink">SEO checklist</p>
            <p className="text-xs text-muted">
              Meta title ~30–60 chars, description ~120–160. The post title is the H1. Set a publish date by
              switching status to Published.
            </p>
            <Field label="Meta title">
              <input
                className="field-input"
                value={form.metaTitle}
                onChange={(e) => set('metaTitle', e.target.value)}
              />
            </Field>
            <Field label="Meta description">
              <textarea
                className="field-input min-h-24"
                value={form.metaDescription}
                onChange={(e) => set('metaDescription', e.target.value)}
              />
            </Field>
            <Field label="OG image URL">
              <input
                className="field-input"
                value={form.ogImage}
                onChange={(e) => set('ogImage', e.target.value)}
              />
            </Field>
          </Panel>
        </div>
      </div>
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="field-label">{label}</span>
      {children}
    </label>
  );
}
