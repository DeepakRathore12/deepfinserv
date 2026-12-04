'use client';

import { useRef } from 'react';

/** Lightweight rich-text helper that writes allowlisted HTML tags into a textarea. */
export function HtmlEditor({
  label,
  value,
  onChange,
  rows = 10,
  error,
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  rows?: number;
  error?: string | null;
  hint?: string | null;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  function wrap(before: string, after = before) {
    const el = ref.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = value.slice(start, end) || 'text';
    const next = value.slice(0, start) + before + selected + after + value.slice(end);
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + before.length, start + before.length + selected.length);
    });
  }

  const btn =
    'rounded-md border border-hairline bg-white px-2 py-1 text-xs font-semibold text-ink hover:bg-surface';

  return (
    <label className="field-label">
      {label}
      <div className="mb-1.5 flex flex-wrap gap-1">
        <button type="button" className={btn} onClick={() => wrap('<strong>', '</strong>')}>
          Bold
        </button>
        <button type="button" className={btn} onClick={() => wrap('<em>', '</em>')}>
          Italic
        </button>
        <button type="button" className={btn} onClick={() => wrap('<u>', '</u>')}>
          Underline
        </button>
        <button type="button" className={btn} onClick={() => wrap('<h2>', '</h2>')}>
          H2
        </button>
        <button type="button" className={btn} onClick={() => wrap('<h3>', '</h3>')}>
          H3
        </button>
        <button type="button" className={btn} onClick={() => wrap('<p>', '</p>')}>
          P
        </button>
        <button type="button" className={btn} onClick={() => wrap('<ul>\n<li>', '</li>\n</ul>')}>
          List
        </button>
        <button type="button" className={btn} onClick={() => wrap('<ol>\n<li>', '</li>\n</ol>')}>
          Numbered
        </button>
        <button type="button" className={btn} onClick={() => wrap('<a href="https://">', '</a>')}>
          Link
        </button>
        <button type="button" className={btn} onClick={() => wrap('<blockquote>', '</blockquote>')}>
          Quote
        </button>
        <button
          type="button"
          className={btn}
          onClick={() => wrap('<table><tr><th>A</th><th>B</th></tr><tr><td>', '</td><td>—</td></tr></table>')}
        >
          Table
        </button>
        <button type="button" className={btn} onClick={() => wrap('<img src="https://" alt="', '" />')}>
          Image
        </button>
      </div>
      <textarea
        ref={ref}
        className={`field-input min-h-40 font-mono text-sm ${error ? 'border-danger bg-[#fff5f5]' : ''}`}
        rows={rows}
        value={value}
        aria-invalid={error ? true : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {error ? <span className="field-error">{error}</span> : null}
      {!error && hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  );
}
