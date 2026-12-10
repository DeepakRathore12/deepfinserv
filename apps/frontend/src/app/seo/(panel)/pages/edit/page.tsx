'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useMemo, useState } from 'react';
import type { PageDocument } from '@dk/shared';
import { seoLengthHints } from '@dk/shared';
import { PageHead, Panel } from '@/components/admin/ui';
import { seoSend, useSeo } from '@/components/seo/useSeo';
import { ApiError } from '@/lib/api';

type Tab = 'seo' | 'onpage' | 'faqs' | 'sections';

interface DocResponse {
  data: {
    path: string;
    draft: PageDocument;
    published: PageDocument;
    dirty: boolean;
    publishedAt: string | null;
    updatedAt: string;
  };
}

function EditorInner() {
  const router = useRouter();
  const params = useSearchParams();
  const path = params.get('path') || '/';
  const { data, error, reload } = useSeo<DocResponse>(
    path ? `/pages/document?path=${encodeURIComponent(path)}` : null,
  );
  const [draftDoc, setDraftDoc] = useState<PageDocument | null>(null);
  const [tab, setTab] = useState<Tab>('seo');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const doc = draftDoc ?? data?.data.draft ?? null;
  const setDoc = (next: PageDocument) => setDraftDoc(next);

  const hints = useMemo(() => (doc ? seoLengthHints(doc.seo) : null), [doc]);
  const dirty =
    data?.data.dirty || (doc && data ? JSON.stringify(doc) !== JSON.stringify(data.data.draft) : false);

  async function saveDraft() {
    if (!doc) return;
    setBusy(true);
    setMsg(null);
    try {
      await seoSend('PUT', '/pages/document', { path, document: doc });
      setDraftDoc(null);
      setMsg('Draft saved');
      reload();
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  }

  async function publish() {
    if (!doc) return;
    setBusy(true);
    setMsg(null);
    try {
      await seoSend('PUT', '/pages/document', { path, document: doc });
      await seoSend('POST', '/pages/publish', { path });
      setDraftDoc(null);
      setMsg('Published to the live site');
      reload();
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : 'Could not publish');
    } finally {
      setBusy(false);
    }
  }

  async function revert() {
    setBusy(true);
    setMsg(null);
    try {
      await seoSend('POST', '/pages/revert', { path });
      setDraftDoc(null);
      setMsg('Draft reverted to published');
      reload();
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : 'Could not revert');
    } finally {
      setBusy(false);
    }
  }

  if (error) return <p className="field-error">{error}</p>;
  if (!doc) return <p className="text-muted">Loading…</p>;

  const tabs: { id: Tab; label: string }[] = [
    { id: 'seo', label: 'SEO' },
    { id: 'onpage', label: 'On-page' },
    { id: 'faqs', label: 'FAQs' },
    { id: 'sections', label: 'Sections / body' },
  ];

  return (
    <>
      <p className="mb-2 text-sm text-muted">
        <Link href="/seo/pages" className="font-semibold text-indigo">
          Pages
        </Link>
        {' / '}
        <span className="font-mono">{path}</span>
      </p>
      <PageHead
        title="Edit page content"
        sub={dirty ? 'Unsaved or unpublished draft changes' : 'In sync with published'}
        actions={
          <div className="flex flex-wrap gap-2">
            <a href={path === '/' ? '/' : path} target="_blank" rel="noreferrer" className="btn btn-ghost">
              Preview
            </a>
            <button className="btn btn-ghost" disabled={busy} onClick={revert}>
              Revert draft
            </button>
            <button className="btn btn-ghost" disabled={busy} onClick={saveDraft}>
              Save draft
            </button>
            <button className="btn btn-primary" disabled={busy} onClick={publish}>
              {busy ? 'Working…' : 'Publish'}
            </button>
          </div>
        }
      />
      {msg && <p className="mb-4 text-sm text-muted">{msg}</p>}

      <div className="mb-4 flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-lg px-3 py-2 text-sm font-semibold ${tab === t.id ? 'bg-indigo text-white' : 'bg-surface text-ink'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'seo' && (
        <Panel className="space-y-4">
          <Field
            label={`Meta title (${hints?.titleChars ?? 0} chars — aim 30–60)`}
            hint={
              hints && !hints.titleOk && (hints.titleChars ?? 0) > 0
                ? 'Length outside the usual SERP range'
                : undefined
            }
          >
            <input
              className="field-input"
              value={doc.seo.metaTitle ?? ''}
              onChange={(e) => setDoc({ ...doc, seo: { ...doc.seo, metaTitle: e.target.value || null } })}
            />
          </Field>
          <Field
            label={`Meta description (${hints?.descriptionChars ?? 0} chars — aim 120–160)`}
            hint={
              hints && !hints.descriptionOk && (hints.descriptionChars ?? 0) > 0
                ? 'Length outside the usual SERP range'
                : undefined
            }
          >
            <textarea
              className="field-input min-h-24"
              value={doc.seo.metaDescription ?? ''}
              onChange={(e) =>
                setDoc({ ...doc, seo: { ...doc.seo, metaDescription: e.target.value || null } })
              }
            />
          </Field>
          <Field label="OG title">
            <input
              className="field-input"
              value={doc.seo.ogTitle ?? ''}
              onChange={(e) => setDoc({ ...doc, seo: { ...doc.seo, ogTitle: e.target.value || null } })}
            />
          </Field>
          <Field label="OG description">
            <textarea
              className="field-input min-h-20"
              value={doc.seo.ogDescription ?? ''}
              onChange={(e) => setDoc({ ...doc, seo: { ...doc.seo, ogDescription: e.target.value || null } })}
            />
          </Field>
          <Field label="OG image URL">
            <input
              className="field-input"
              value={doc.seo.ogImage ?? ''}
              onChange={(e) => setDoc({ ...doc, seo: { ...doc.seo, ogImage: e.target.value || null } })}
            />
          </Field>
          <label className="flex items-center gap-2 text-sm text-ink">
            <input
              type="checkbox"
              checked={Boolean(doc.seo.noindex)}
              onChange={(e) => setDoc({ ...doc, seo: { ...doc.seo, noindex: e.target.checked } })}
            />
            noindex (hide from search engines)
          </label>
        </Panel>
      )}

      {tab === 'onpage' && (
        <Panel className="space-y-4">
          <Field label="H1">
            <input
              className="field-input"
              value={doc.onPage.h1}
              onChange={(e) => setDoc({ ...doc, onPage: { ...doc.onPage, h1: e.target.value } })}
            />
          </Field>
          <Field label="Intro / supporting sentence">
            <textarea
              className="field-input min-h-28"
              value={doc.onPage.intro}
              onChange={(e) => setDoc({ ...doc, onPage: { ...doc.onPage, intro: e.target.value } })}
            />
          </Field>
        </Panel>
      )}

      {tab === 'faqs' && (
        <Panel className="space-y-4">
          <p className="text-sm text-muted">
            FAQ copy is for visitors and AI search readability. We do not emit FAQPage rich-result markup.
          </p>
          {doc.faqs.map((f, i) => (
            <div key={i} className="space-y-2 rounded-xl border border-hairline p-4">
              <input
                className="field-input"
                placeholder="Question"
                value={f.q}
                onChange={(e) => {
                  const faqs = [...doc.faqs];
                  faqs[i] = { ...f, q: e.target.value };
                  setDoc({ ...doc, faqs });
                }}
              />
              <textarea
                className="field-input min-h-20"
                placeholder="Answer"
                value={f.a}
                onChange={(e) => {
                  const faqs = [...doc.faqs];
                  faqs[i] = { ...f, a: e.target.value };
                  setDoc({ ...doc, faqs });
                }}
              />
              <button
                type="button"
                className="text-sm font-semibold text-danger"
                onClick={() => setDoc({ ...doc, faqs: doc.faqs.filter((_, j) => j !== i) })}
              >
                Remove
              </button>
            </div>
          ))}
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setDoc({ ...doc, faqs: [...doc.faqs, { q: '', a: '' }] })}
          >
            Add FAQ
          </button>
        </Panel>
      )}

      {tab === 'sections' && (
        <Panel className="space-y-4">
          <p className="text-sm text-muted">
            Section keys depend on the page (hero eyebrow, process title, Markdown body, etc.).
          </p>
          {Object.entries(doc.sections).map(([key, value]) => (
            <Field key={key} label={key}>
              <textarea
                className="field-input min-h-24 font-mono text-sm"
                value={value}
                onChange={(e) => setDoc({ ...doc, sections: { ...doc.sections, [key]: e.target.value } })}
              />
            </Field>
          ))}
          <AddSection
            onAdd={(key) => {
              if (!key || doc.sections[key] !== undefined) return;
              setDoc({ ...doc, sections: { ...doc.sections, [key]: '' } });
            }}
          />
        </Panel>
      )}

      <button
        type="button"
        className="mt-6 text-sm font-semibold text-indigo"
        onClick={() => router.push('/seo/pages')}
      >
        Back to list
      </button>
    </>
  );
}

function AddSection({ onAdd }: { onAdd: (key: string) => void }) {
  const [key, setKey] = useState('');
  return (
    <div className="flex flex-wrap gap-2">
      <input
        className="field-input max-w-xs"
        placeholder="newSectionKey"
        value={key}
        onChange={(e) => setKey(e.target.value.trim())}
      />
      <button
        type="button"
        className="btn btn-ghost"
        onClick={() => {
          onAdd(key);
          setKey('');
        }}
      >
        Add section field
      </button>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="field-label">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-xs text-marigold-deep">{hint}</span> : null}
    </label>
  );
}

export default function SeoPageEditor() {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <EditorInner />
    </Suspense>
  );
}
