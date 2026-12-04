/**
 * Allowlisted HTML sanitizer for SEO landing rich text.
 * Strips scripts, event handlers, and non-https images.
 */
const ALLOWED = new Set([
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
  'u',
  'blockquote',
  'a',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'img',
]);

function escapeAttr(v: string): string {
  return v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function sanitizeAttrs(tag: string, raw: string): string {
  const attrs: string[] = [];
  if (tag === 'a') {
    const href = /href\s*=\s*"([^"]*)"/i.exec(raw) || /href\s*=\s*'([^']*)'/i.exec(raw);
    if (href?.[1]) {
      const h = href[1].trim();
      if (/^(?:https?:\/\/|\/(?!\/))[^\s]*$/i.test(h) && !/^(?:javascript|vbscript|data):/i.test(h)) {
        attrs.push(`href="${escapeAttr(h)}"`);
        if (/^https?:\/\//i.test(h)) attrs.push('rel="noopener noreferrer"');
      }
    }
  }
  if (tag === 'img') {
    const src = /src\s*=\s*"([^"]*)"/i.exec(raw) || /src\s*=\s*'([^']*)'/i.exec(raw);
    const alt = /alt\s*=\s*"([^"]*)"/i.exec(raw) || /alt\s*=\s*'([^']*)'/i.exec(raw);
    if (src?.[1] && /^https:\/\/[^\s]+$/i.test(src[1].trim())) {
      attrs.push(`src="${escapeAttr(src[1].trim())}"`);
      attrs.push(`alt="${escapeAttr(alt?.[1] ?? '')}"`);
      attrs.push('loading="lazy"');
    } else {
      return '';
    }
  }
  return attrs.length ? ' ' + attrs.join(' ') : '';
}

/** Convert untrusted HTML to a safe subset. */
export function sanitizeLandingHtml(input: string): string {
  if (!input) return '';
  let html = input.replace(/<script\b[\s\S]*?<\/script\s*>/gi, '');
  html = html.replace(/<style\b[\s\S]*?<\/style\s*>/gi, '');
  html = html.replace(/<!--[\s\S]*?-->/g, '');
  html = html.replace(/\bon\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  return html.replace(/<\/?([a-z0-9]+)(\s[^>]*)?>/gi, (full, tagRaw: string, attrsRaw = '') => {
    const tag = tagRaw.toLowerCase();
    const closing = full.startsWith('</');
    if (!ALLOWED.has(tag)) return '';
    if (closing) return `</${tag}>`;
    if (tag === 'br') return '<br />';
    const attrs = sanitizeAttrs(tag, attrsRaw || '');
    if (tag === 'img' && !attrs) return '';
    return `<${tag}${attrs}>`;
  });
}

/** Reject custom schema that tries to force FAQ rich results. */
export function scrubSchemaJson(raw: unknown): Record<string, unknown> | null {
  if (raw == null) return null;
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      throw new Error('schema_json must be valid JSON');
    }
  }
  if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) {
    throw new Error('schema_json must be a JSON object');
  }
  const clone = JSON.parse(JSON.stringify(obj)) as Record<string, unknown>;
  const stripFaq = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const n of node) stripFaq(n);
      return;
    }
    const rec = node as Record<string, unknown>;
    const t = rec['@type'];
    if (t === 'FAQPage' || (Array.isArray(t) && t.includes('FAQPage'))) {
      delete rec['@type'];
      delete rec.mainEntity;
    }
    for (const v of Object.values(rec)) stripFaq(v);
  };
  stripFaq(clone);
  return clone;
}
