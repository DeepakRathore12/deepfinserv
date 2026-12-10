'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { buildLandingPath, landingBodyTooThin, landingSeoLengthHints } from '@dk/shared';
import { PageHead, Panel, Status } from '@/components/admin/ui';
import { HtmlEditor } from '@/components/seo/HtmlEditor';
import { seoSend, useSeo } from '@/components/seo/useSeo';
import { ApiError, api } from '@/lib/api';
import { SITE } from '@/lib/site';

interface Product {
  id: string;
  slug: string;
  name: string;
  active: boolean;
}
interface Location {
  id: string;
  slug: string;
  name: string;
}
interface Faq {
  id?: string;
  question: string;
  answer: string;
  sortOrder: number;
}
interface LinkRow {
  id?: string;
  label: string;
  href: string;
  sortOrder: number;
}

export interface LandingForm {
  id?: string;
  productId: string;
  stateId: string;
  cityId: string;
  heading: string;
  path: string;
  shortDescription: string;
  mainDescription: string;
  subDescription: string;
  featuredImage: string;
  featuredImageAlt: string;
  metaTitle: string;
  metaDescription: string;
  metaKeywords: string;
  focusKeyword: string;
  secondaryKeywords: string;
  canonicalUrl: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  robotsIndex: boolean;
  robotsFollow: boolean;
  schemaJson: string;
  breadcrumbLabel: string;
  status: 'draft' | 'published' | 'archived';
  faqs: Faq[];
  internalLinks: LinkRow[];
}

const SAFE_PREVIEW_TAGS = new Set([
  'p',
  'br',
  'h2',
  'h3',
  'h4',
  'ul',
  'ol',
  'li',
  'strong',
  'b',
  'em',
  'i',
  'a',
  'img',
  'blockquote',
  'hr',
]);

function sanitizePreviewHtml(input: string): string {
  if (!input) return '';
  const html = input
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<style\b[\s\S]*?<\/style\s*>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\bon\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  const esc = (v: string) =>
    v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return html.replace(/<\/?([a-z0-9]+)(\s[^>]*)?>/gi, (full, tagRaw: string, attrsRaw = '') => {
    const tag = tagRaw.toLowerCase();
    if (!SAFE_PREVIEW_TAGS.has(tag)) return '';
    if (full.startsWith('</')) return `</${tag}>`;
    if (tag === 'br') return '<br />';
    if (tag === 'a') {
      const m = /href\s*=\s*"([^"]*)"/i.exec(attrsRaw) || /href\s*=\s*'([^']*)'/i.exec(attrsRaw);
      const h = m?.[1]?.trim() ?? '';
      if (/^(?:https?:\/\/|\/(?!\/))[^\s]*$/i.test(h) && !/^(?:javascript|vbscript|data):/i.test(h)) {
        return `<a href="${esc(h)}" rel="noopener noreferrer">`;
      }
      return '<a>';
    }
    if (tag === 'img') {
      const m = /src\s*=\s*"([^"]*)"/i.exec(attrsRaw) || /src\s*=\s*'([^']*)'/i.exec(attrsRaw);
      const s = m?.[1]?.trim() ?? '';
      if (/^https:\/\/[^\s]+$/i.test(s)) {
        const alt =
          (/alt\s*=\s*"([^"]*)"/i.exec(attrsRaw) || /alt\s*=\s*'([^']*)'/i.exec(attrsRaw))?.[1] ?? '';
        return `<img src="${esc(s)}" alt="${esc(alt)}" loading="lazy">`;
      }
      return '';
    }
    return `<${tag}>`;
  });
}

const empty = (): LandingForm => ({
  productId: '',
  stateId: '',
  cityId: '',
  heading: '',
  path: '',
  shortDescription: '',
  mainDescription: '',
  subDescription: '',
  featuredImage: '',
  featuredImageAlt: '',
  metaTitle: '',
  metaDescription: '',
  metaKeywords: '',
  focusKeyword: '',
  secondaryKeywords: '',
  canonicalUrl: '',
  ogTitle: '',
  ogDescription: '',
  ogImage: '',
  robotsIndex: true,
  robotsFollow: true,
  schemaJson: '',
  breadcrumbLabel: '',
  status: 'draft',
  faqs: [],
  internalLinks: [],
});

type Tab = 'info' | 'content' | 'faqs' | 'seo' | 'extra' | 'preview';

export function LandingEditor({ initialId }: { initialId?: string }) {
  const router = useRouter();
  const { data: products } = useSeo<{ data: Product[] }>('/products');
  const { data: states } = useSeo<{ data: Location[] }>('/locations/states');
  const [form, setForm] = useState<LandingForm>(empty());
  const [cities, setCities] = useState<Location[]>([]);
  const [tab, setTab] = useState<Tab>('info');
  const [previewMode, setPreviewMode] = useState<'desktop' | 'mobile'>('desktop');
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(!initialId);

  useEffect(() => {
    if (!initialId) return;
    let live = true;
    api<{ data: Record<string, unknown> }>(`/seo/landings/${initialId}`)
      .then((r) => {
        if (!live) return;
        const d = r.data;
        setForm({
          id: d.id as string,
          productId: (d.productId as string) || '',
          stateId: (d.stateId as string) || '',
          cityId: (d.cityId as string) || '',
          heading: (d.heading as string) || '',
          path: (d.path as string) || '',
          shortDescription: (d.shortDescription as string) || '',
          mainDescription: (d.mainDescription as string) || '',
          subDescription: (d.subDescription as string) || '',
          featuredImage: (d.featuredImage as string) || '',
          featuredImageAlt: (d.featuredImageAlt as string) || '',
          metaTitle: (d.metaTitle as string) || '',
          metaDescription: (d.metaDescription as string) || '',
          metaKeywords: (d.metaKeywords as string) || '',
          focusKeyword: (d.focusKeyword as string) || '',
          secondaryKeywords: (d.secondaryKeywords as string) || '',
          canonicalUrl: (d.canonicalUrl as string) || '',
          ogTitle: (d.ogTitle as string) || '',
          ogDescription: (d.ogDescription as string) || '',
          ogImage: (d.ogImage as string) || '',
          robotsIndex: d.robotsIndex !== false,
          robotsFollow: d.robotsFollow !== false,
          schemaJson: d.schemaJson ? JSON.stringify(d.schemaJson, null, 2) : '',
          breadcrumbLabel: (d.breadcrumbLabel as string) || '',
          status: (d.status as LandingForm['status']) || 'draft',
          faqs: ((d.faqs as Faq[]) || []).map((f, i) => ({
            ...f,
            sortOrder: f.sortOrder ?? i,
          })),
          internalLinks: ((d.internalLinks as LinkRow[]) || []).map((l, i) => ({
            ...l,
            sortOrder: l.sortOrder ?? i,
          })),
        });
        setLoaded(true);
      })
      .catch((e) => {
        if (!live) return;
        setError(e instanceof ApiError ? e.message : 'Could not load page');
        setLoaded(true);
      });
    return () => {
      live = false;
    };
  }, [initialId]);

  useEffect(() => {
    if (!form.stateId) return;
    let live = true;
    api<{ data: Location[] }>(`/seo/locations/cities/${form.stateId}`)
      .then((r) => {
        if (live) setCities(r.data);
      })
      .catch(() => {
        if (live) setCities([]);
      });
    return () => {
      live = false;
    };
  }, [form.stateId]);

  const visibleCities = form.stateId ? cities : [];
  const product = (products?.data ?? []).find((p) => p.id === form.productId);
  const state = (states?.data ?? []).find((s) => s.id === form.stateId);
  const city = visibleCities.find((c) => c.id === form.cityId);

  function autoPathFor(
    nextProductId: string,
    nextStateId: string,
    nextCityId: string,
    nextCities: Location[],
  ) {
    if (initialId) return null;
    const p = (products?.data ?? []).find((x) => x.id === nextProductId);
    if (!p) return null;
    const st = (states?.data ?? []).find((x) => x.id === nextStateId);
    const ct = nextCities.find((x) => x.id === nextCityId);
    return buildLandingPath(p.slug, st?.slug, ct?.slug);
  }

  const hints = landingSeoLengthHints(form);
  const tabs: { id: Tab; label: string }[] = [
    { id: 'info', label: 'Page info' },
    { id: 'content', label: 'Content' },
    { id: 'faqs', label: 'FAQs' },
    { id: 'seo', label: 'SEO metadata' },
    { id: 'extra', label: 'Extra' },
    { id: 'preview', label: 'Preview' },
  ];

  function patch<K extends keyof LandingForm>(key: K, value: LandingForm[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setFieldErrors((errs) => {
      if (!errs[key as string]) return errs;
      const next = { ...errs };
      delete next[key as string];
      return next;
    });
  }

  const FIELD_LABELS: Record<string, string> = {
    productId: 'Product',
    stateId: 'State',
    cityId: 'City',
    heading: 'Page heading',
    path: 'URL path',
    shortDescription: 'Short description',
    mainDescription: 'Main description',
    subDescription: 'Sub description',
    featuredImage: 'Featured image URL',
    featuredImageAlt: 'Featured image alt',
    metaTitle: 'Meta title',
    metaDescription: 'Meta description',
    metaKeywords: 'Meta keywords',
    focusKeyword: 'Focus keyword',
    secondaryKeywords: 'Secondary keywords',
    canonicalUrl: 'Canonical URL',
    ogTitle: 'OG title',
    ogDescription: 'OG description',
    ogImage: 'OG image URL',
    schemaJson: 'Custom JSON-LD',
    breadcrumbLabel: 'Breadcrumb label',
  };

  function tabForField(key: string): Tab {
    if (['shortDescription', 'mainDescription', 'subDescription'].includes(key)) return 'content';
    if (
      [
        'metaTitle',
        'metaDescription',
        'metaKeywords',
        'focusKeyword',
        'secondaryKeywords',
        'canonicalUrl',
        'ogTitle',
        'ogDescription',
        'ogImage',
        'robotsIndex',
        'robotsFollow',
      ].includes(key)
    ) {
      return 'seo';
    }
    if (
      ['featuredImage', 'featuredImageAlt', 'schemaJson', 'breadcrumbLabel'].includes(key) ||
      key.startsWith('internalLinks') ||
      key.startsWith('faqs')
    ) {
      return 'extra';
    }
    return 'info';
  }

  function applySaveError(e: unknown) {
    if (e instanceof ApiError) {
      const fields = e.fields ?? {};
      setFieldErrors(fields);
      setError(e.message);
      const firstKey = Object.keys(fields)[0];
      if (firstKey) setTab(tabForField(firstKey));
      else if (/main content|unique main|too thin|doorway/i.test(e.message)) setTab('content');
      return;
    }
    setFieldErrors({});
    setError(e instanceof SyntaxError ? 'Invalid schema JSON' : 'Save failed');
  }

  function blankToNull(v: string): string | null {
    const t = v.trim();
    return t ? t : null;
  }

  function payload(status: LandingForm['status']) {
    let schemaJson: unknown = null;
    if (form.schemaJson.trim()) {
      schemaJson = JSON.parse(form.schemaJson);
    }
    return {
      productId: form.productId,
      stateId: form.stateId || null,
      cityId: form.cityId || null,
      heading: form.heading,
      path: form.path.replace(/^\/+/, ''),
      shortDescription: form.shortDescription,
      mainDescription: form.mainDescription,
      subDescription: form.subDescription,
      featuredImage: blankToNull(form.featuredImage),
      featuredImageAlt: blankToNull(form.featuredImageAlt),
      metaTitle: blankToNull(form.metaTitle),
      metaDescription: blankToNull(form.metaDescription),
      metaKeywords: blankToNull(form.metaKeywords),
      focusKeyword: blankToNull(form.focusKeyword),
      secondaryKeywords: blankToNull(form.secondaryKeywords),
      canonicalUrl: blankToNull(form.canonicalUrl),
      ogTitle: blankToNull(form.ogTitle),
      ogDescription: blankToNull(form.ogDescription),
      ogImage: blankToNull(form.ogImage),
      robotsIndex: form.robotsIndex,
      robotsFollow: form.robotsFollow,
      schemaJson,
      breadcrumbLabel: blankToNull(form.breadcrumbLabel),
      status,
      faqs: form.faqs
        .filter((f) => f.question.trim() || f.answer.trim())
        .map((f, i) => ({
          question: f.question,
          answer: f.answer,
          sortOrder: i,
        })),
      internalLinks: form.internalLinks
        .filter((l) => l.label.trim() || l.href.trim())
        .map((l, i) => ({
          label: l.label,
          href: l.href,
          sortOrder: i,
        })),
    };
  }

  async function save(status: LandingForm['status']) {
    setSaving(true);
    setError(null);
    setFieldErrors({});

    if (status === 'published') {
      const hasLocation = Boolean(form.stateId || form.cityId);
      if (landingBodyTooThin(form.mainDescription, hasLocation)) {
        const msg =
          'Location pages need unique main content (at least ~280 characters of text) before publishing';
        setFieldErrors({ mainDescription: msg });
        setError(msg);
        setTab('content');
        setSaving(false);
        return;
      }
      if (!form.metaTitle.trim() || !form.metaDescription.trim()) {
        const fields: Record<string, string> = {};
        if (!form.metaTitle.trim()) fields.metaTitle = 'Meta title is required to publish';
        if (!form.metaDescription.trim()) fields.metaDescription = 'Meta description is required to publish';
        setFieldErrors(fields);
        setError('Add required SEO metadata before publishing');
        setTab('seo');
        setSaving(false);
        return;
      }
    }

    try {
      const body = payload(status);
      if (form.id) {
        await seoSend('PUT', `/landings/${form.id}`, body);
        setForm((f) => ({ ...f, status }));
      } else {
        const res = await seoSend<{ data: { id: string } }>('POST', '/landings', body);
        router.replace(`/seo/landings/${res.data.id}`);
      }
    } catch (e) {
      applySaveError(e);
    } finally {
      setSaving(false);
    }
  }

  const snippetTitle = form.metaTitle || form.heading || 'Meta title';
  const snippetDesc = form.metaDescription || 'Meta description will appear here.';
  const publicUrl = `${SITE.url}/${form.path.replace(/^\/+/, '')}`;

  const breadcrumbPreview = useMemo(() => {
    const parts = ['Home', product?.name || 'Product'];
    if (state) parts.push(state.name);
    if (city) parts.push(city.name);
    return parts.join(' › ');
  }, [product, state, city]);

  if (!loaded) return <p className="text-muted">Loading…</p>;

  return (
    <>
      <PageHead
        title={form.id ? 'Edit SEO page' : 'Create SEO page'}
        sub={form.path ? `/${form.path}` : 'Product × location landing page'}
        actions={
          <div className="flex flex-wrap gap-2">
            {form.id ? <Status value={form.status} /> : null}
            <button type="button" className="btn btn-ghost" disabled={saving} onClick={() => save('draft')}>
              Save draft
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={saving}
              onClick={() => save('published')}
            >
              Publish
            </button>
          </div>
        }
      />
      {(error || Object.keys(fieldErrors).length > 0) && (
        <div className="mb-4 rounded-xl border border-danger/30 bg-[#fff5f5] px-4 py-3">
          <p className="m-0 text-sm font-bold text-danger">{error || 'Please fix the fields below'}</p>
          {Object.keys(fieldErrors).length > 0 ? (
            <ul className="mt-2 mb-0 list-disc pl-5 text-sm text-danger">
              {Object.entries(fieldErrors).map(([key, msg]) => (
                <li key={key}>
                  <button
                    type="button"
                    className="cursor-pointer border-0 bg-transparent p-0 font-semibold text-danger underline"
                    onClick={() => setTab(tabForField(key))}
                  >
                    {FIELD_LABELS[key] || key}
                  </button>
                  : {msg}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}
      <div className="mb-4 flex flex-wrap gap-2">
        {tabs.map((t) => {
          const hasErr = Object.keys(fieldErrors).some((k) => tabForField(k) === t.id);
          return (
            <button
              key={t.id}
              type="button"
              className={`rounded-full px-4 py-2 text-sm font-semibold ${tab === t.id ? 'bg-indigo text-white' : 'bg-white text-ink border border-hairline'}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
              {hasErr ? (
                <span className="ml-1.5 inline-block h-2 w-2 rounded-full bg-danger" aria-hidden />
              ) : null}
            </button>
          );
        })}
      </div>

      {tab === 'info' && (
        <Panel className="grid gap-4 sm:grid-cols-2">
          <label className="field-label">
            Product
            <select
              className="field-input"
              value={form.productId}
              onChange={(e) => {
                const nextPid = e.target.value;
                const auto = autoPathFor(nextPid, form.stateId, form.cityId, visibleCities);
                setForm((f) => ({ ...f, productId: nextPid, ...(auto ? { path: auto } : {}) }));
              }}
              required
            >
              <option value="">Select product</option>
              {(products?.data ?? [])
                .filter((p) => p.active)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
          </label>
          <label className="field-label">
            State (optional)
            <select
              className="field-input"
              value={form.stateId}
              onChange={(e) => {
                const nextSid = e.target.value;
                setCities([]);
                const auto = autoPathFor(form.productId, nextSid, '', []);
                setForm((f) => ({ ...f, stateId: nextSid, cityId: '', ...(auto ? { path: auto } : {}) }));
              }}
            >
              <option value="">None — product-level page</option>
              {(states?.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label">
            City (optional)
            <select
              className="field-input"
              value={form.cityId}
              onChange={(e) => {
                const nextCid = e.target.value;
                const auto = autoPathFor(form.productId, form.stateId, nextCid, visibleCities);
                setForm((f) => ({ ...f, cityId: nextCid, ...(auto ? { path: auto } : {}) }));
              }}
              disabled={!form.stateId}
            >
              <option value="">None — state-level page</option>
              {visibleCities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Page heading (H1)
            <input
              className="field-input"
              value={form.heading}
              onChange={(e) => patch('heading', e.target.value)}
            />
          </label>
          <label className="field-label sm:col-span-2">
            URL slug / path
            <input
              className="field-input font-mono"
              value={form.path}
              onChange={(e) => patch('path', e.target.value)}
            />
            <span className="field-hint">{publicUrl}</span>
          </label>
        </Panel>
      )}

      {tab === 'content' && (
        <div className="flex flex-col gap-4">
          <Panel>
            <HtmlEditor
              label="Short description"
              value={form.shortDescription}
              onChange={(v) => patch('shortDescription', v)}
              rows={6}
            />
          </Panel>
          <Panel>
            <HtmlEditor
              label="Main description"
              value={form.mainDescription}
              onChange={(v) => patch('mainDescription', v)}
              rows={14}
              error={fieldErrors.mainDescription}
              hint={
                form.stateId || form.cityId
                  ? 'Location pages need unique main copy (about 280+ characters of text) before publish.'
                  : null
              }
            />
          </Panel>
          <Panel>
            <HtmlEditor
              label="Sub description"
              value={form.subDescription}
              onChange={(v) => patch('subDescription', v)}
              rows={8}
            />
          </Panel>
        </div>
      )}

      {tab === 'faqs' && (
        <Panel>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="m-0 text-base font-bold">FAQs</h2>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() =>
                patch('faqs', [...form.faqs, { question: '', answer: '', sortOrder: form.faqs.length }])
              }
            >
              Add FAQ
            </button>
          </div>
          {!form.faqs.length ? (
            <p className="text-sm text-muted">
              No FAQs yet. FAQ text is shown on the page; FAQPage rich results are not used.
            </p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-4 p-0">
              {form.faqs.map((f, i) => (
                <li key={i} className="rounded-xl border border-hairline p-4">
                  <div className="mb-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="text-xs font-semibold text-indigo"
                      disabled={i === 0}
                      onClick={() => {
                        const next = [...form.faqs];
                        [next[i - 1], next[i]] = [next[i]!, next[i - 1]!];
                        patch('faqs', next);
                      }}
                    >
                      Up
                    </button>
                    <button
                      type="button"
                      className="text-xs font-semibold text-indigo"
                      disabled={i === form.faqs.length - 1}
                      onClick={() => {
                        const next = [...form.faqs];
                        [next[i], next[i + 1]] = [next[i + 1]!, next[i]!];
                        patch('faqs', next);
                      }}
                    >
                      Down
                    </button>
                    <button
                      type="button"
                      className="text-xs font-semibold text-danger"
                      onClick={() =>
                        patch(
                          'faqs',
                          form.faqs.filter((_, j) => j !== i),
                        )
                      }
                    >
                      Delete
                    </button>
                  </div>
                  <label className="field-label">
                    Question
                    <input
                      className="field-input"
                      value={f.question}
                      onChange={(e) => {
                        const next = [...form.faqs];
                        next[i] = { ...f, question: e.target.value };
                        patch('faqs', next);
                      }}
                    />
                  </label>
                  <label className="field-label mt-2">
                    Answer
                    <textarea
                      className="field-input"
                      rows={3}
                      value={f.answer}
                      onChange={(e) => {
                        const next = [...form.faqs];
                        next[i] = { ...f, answer: e.target.value };
                        patch('faqs', next);
                      }}
                    />
                  </label>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}

      {tab === 'seo' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel className="flex flex-col gap-3">
            <label className="field-label">
              Meta title
              <input
                className={`field-input ${fieldErrors.metaTitle ? 'border-danger bg-[#fff5f5]' : ''}`}
                value={form.metaTitle}
                onChange={(e) => patch('metaTitle', e.target.value)}
              />
              {fieldErrors.metaTitle ? (
                <span className="field-error">{fieldErrors.metaTitle}</span>
              ) : (
                <span className={`field-hint ${hints.titleOk ? '' : 'text-marigold-deep'}`}>
                  {hints.titleChars} chars (aim 50–60)
                </span>
              )}
            </label>
            <label className="field-label">
              Meta description
              <textarea
                className={`field-input ${fieldErrors.metaDescription ? 'border-danger bg-[#fff5f5]' : ''}`}
                rows={3}
                value={form.metaDescription}
                onChange={(e) => patch('metaDescription', e.target.value)}
              />
              {fieldErrors.metaDescription ? (
                <span className="field-error">{fieldErrors.metaDescription}</span>
              ) : (
                <span className={`field-hint ${hints.descriptionOk ? '' : 'text-marigold-deep'}`}>
                  {hints.descriptionChars} chars (aim 150–160)
                </span>
              )}
            </label>
            <label className="field-label">
              Focus keyword
              <input
                className="field-input"
                value={form.focusKeyword}
                onChange={(e) => patch('focusKeyword', e.target.value)}
              />
              {hints.missingFocusKeyword ? (
                <span className="field-hint text-marigold-deep">Recommended</span>
              ) : null}
            </label>
            <label className="field-label">
              Secondary keywords
              <input
                className="field-input"
                value={form.secondaryKeywords}
                onChange={(e) => patch('secondaryKeywords', e.target.value)}
              />
            </label>
            <label className="field-label">
              Meta keywords
              <input
                className="field-input"
                value={form.metaKeywords}
                onChange={(e) => patch('metaKeywords', e.target.value)}
              />
            </label>
            <label className="field-label">
              Canonical URL
              <input
                className={`field-input ${fieldErrors.canonicalUrl ? 'border-danger bg-[#fff5f5]' : ''}`}
                value={form.canonicalUrl}
                onChange={(e) => patch('canonicalUrl', e.target.value)}
                placeholder={publicUrl}
              />
              {fieldErrors.canonicalUrl ? (
                <span className="field-error">{fieldErrors.canonicalUrl}</span>
              ) : null}
            </label>
            <label className="field-label">
              OG title
              <input
                className="field-input"
                value={form.ogTitle}
                onChange={(e) => patch('ogTitle', e.target.value)}
              />
            </label>
            <label className="field-label">
              OG description
              <textarea
                className="field-input"
                rows={2}
                value={form.ogDescription}
                onChange={(e) => patch('ogDescription', e.target.value)}
              />
            </label>
            <label className="field-label">
              OG image URL
              <input
                className={`field-input ${fieldErrors.ogImage ? 'border-danger bg-[#fff5f5]' : ''}`}
                value={form.ogImage}
                onChange={(e) => patch('ogImage', e.target.value)}
              />
              {fieldErrors.ogImage ? <span className="field-error">{fieldErrors.ogImage}</span> : null}
            </label>
            <div className="flex gap-4">
              <label className="flex items-center gap-2 text-sm font-semibold">
                <input
                  type="checkbox"
                  checked={form.robotsIndex}
                  onChange={(e) => patch('robotsIndex', e.target.checked)}
                />
                Index
              </label>
              <label className="flex items-center gap-2 text-sm font-semibold">
                <input
                  type="checkbox"
                  checked={form.robotsFollow}
                  onChange={(e) => patch('robotsFollow', e.target.checked)}
                />
                Follow
              </label>
            </div>
          </Panel>
          <Panel>
            <p className="text-sm font-bold text-ink">Google snippet preview</p>
            <div className="mt-3 rounded-xl border border-hairline bg-white p-4">
              <p className="m-0 text-sm text-[#202124]">{publicUrl.replace(/^https?:\/\//, '')}</p>
              <p className="m-0 mt-1 text-xl text-[#1a0dab]">{snippetTitle.slice(0, 70)}</p>
              <p className="m-0 mt-1 text-sm text-[#4d5156]">{snippetDesc.slice(0, 160)}</p>
            </div>
            <div className="mt-4 rounded-xl border border-hairline bg-surface p-4">
              <p className="text-sm font-bold">Social preview</p>
              {form.ogImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={form.ogImage} alt="" className="mt-2 max-h-40 w-full rounded-lg object-cover" />
              ) : (
                <div className="mt-2 flex h-28 items-center justify-center rounded-lg bg-white text-sm text-muted">
                  No OG image
                </div>
              )}
              <p className="mt-2 font-bold text-ink">{form.ogTitle || snippetTitle}</p>
              <p className="text-sm text-muted">{form.ogDescription || snippetDesc}</p>
            </div>
          </Panel>
        </div>
      )}

      {tab === 'extra' && (
        <Panel className="flex flex-col gap-3">
          <label className="field-label">
            Breadcrumb label override
            <input
              className="field-input"
              value={form.breadcrumbLabel}
              onChange={(e) => patch('breadcrumbLabel', e.target.value)}
            />
            <span className="field-hint">Default trail: {breadcrumbPreview}</span>
          </label>
          <label className="field-label">
            Featured image URL
            <input
              className={`field-input ${fieldErrors.featuredImage ? 'border-danger bg-[#fff5f5]' : ''}`}
              value={form.featuredImage}
              onChange={(e) => patch('featuredImage', e.target.value)}
            />
            {fieldErrors.featuredImage ? (
              <span className="field-error">{fieldErrors.featuredImage}</span>
            ) : null}
          </label>
          <label className="field-label">
            Featured image alt
            <input
              className="field-input"
              value={form.featuredImageAlt}
              onChange={(e) => patch('featuredImageAlt', e.target.value)}
            />
          </label>
          <label className="field-label">
            Custom JSON-LD (object). FAQPage types are stripped on save.
            <textarea
              className={`field-input font-mono text-sm ${fieldErrors.schemaJson ? 'border-danger bg-[#fff5f5]' : ''}`}
              rows={8}
              value={form.schemaJson}
              onChange={(e) => patch('schemaJson', e.target.value)}
            />
            {fieldErrors.schemaJson ? <span className="field-error">{fieldErrors.schemaJson}</span> : null}
          </label>
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="m-0 text-sm font-bold">Internal links</h3>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() =>
                  patch('internalLinks', [
                    ...form.internalLinks,
                    { label: '', href: '/', sortOrder: form.internalLinks.length },
                  ])
                }
              >
                Add link
              </button>
            </div>
            {form.internalLinks.map((l, i) => (
              <div key={i} className="mb-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                <input
                  className="field-input"
                  placeholder="Label"
                  value={l.label}
                  onChange={(e) => {
                    const next = [...form.internalLinks];
                    next[i] = { ...l, label: e.target.value };
                    patch('internalLinks', next);
                  }}
                />
                <input
                  className="field-input"
                  placeholder="/path"
                  value={l.href}
                  onChange={(e) => {
                    const next = [...form.internalLinks];
                    next[i] = { ...l, href: e.target.value };
                    patch('internalLinks', next);
                  }}
                />
                <button
                  type="button"
                  className="font-semibold text-danger"
                  onClick={() =>
                    patch(
                      'internalLinks',
                      form.internalLinks.filter((_, j) => j !== i),
                    )
                  }
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {tab === 'preview' && (
        <Panel>
          <div className="mb-4 flex gap-2">
            <button
              type="button"
              className={`btn ${previewMode === 'desktop' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setPreviewMode('desktop')}
            >
              Desktop
            </button>
            <button
              type="button"
              className={`btn ${previewMode === 'mobile' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setPreviewMode('mobile')}
            >
              Mobile
            </button>
            {form.status === 'published' && form.path ? (
              <Link href={`/${form.path}`} target="_blank" className="btn btn-ghost">
                Open live page
              </Link>
            ) : null}
          </div>
          <div
            className={`mx-auto rounded-2xl border border-hairline bg-white p-6 ${previewMode === 'mobile' ? 'max-w-[390px]' : 'max-w-3xl'}`}
          >
            <p className="text-xs text-muted">{breadcrumbPreview}</p>
            <h1 className="mt-2 font-display text-3xl font-bold text-ink">
              {form.heading || 'Page heading'}
            </h1>
            <div
              className="prose-dk mt-4 text-muted"
              dangerouslySetInnerHTML={{
                __html: sanitizePreviewHtml(form.shortDescription) || '<p>Short description</p>',
              }}
            />
            <div
              className="prose-dk mt-6"
              dangerouslySetInnerHTML={{
                __html: sanitizePreviewHtml(form.mainDescription) || '<p>Main description</p>',
              }}
            />
            <div
              className="prose-dk mt-6"
              dangerouslySetInnerHTML={{ __html: sanitizePreviewHtml(form.subDescription) || '' }}
            />
            {form.faqs.length ? (
              <div className="mt-8">
                <h2 className="font-display text-xl font-bold">FAQs</h2>
                <ul className="mt-3 space-y-3">
                  {form.faqs.map((f, i) => (
                    <li key={i}>
                      <strong>{f.question || 'Question'}</strong>
                      <p className="m-0 text-sm text-muted">{f.answer || 'Answer'}</p>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </Panel>
      )}
    </>
  );
}
