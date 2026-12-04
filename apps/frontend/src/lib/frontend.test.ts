import { describe, expect, it } from 'vitest';
import { PRODUCT_LIST } from '@dk/shared';
import { digitsOnly, formatRupeeInput, toRupees } from '@/components/forms/inputs';
import { breadcrumbLd, pageMetadata } from './seo';
import { markdownToHtml } from './markdown';
import { parseContact, SITE } from './site';
import sitemap from '../app/sitemap';
import robots from '../app/robots';

describe('input masks', () => {
  it('keeps digits only, up to the limit', () =>
    expect(digitsOnly('98a76-54 3210 99', 10)).toBe('9876543210'));
  it('formats rupees the Indian way and parses them back', () => {
    expect(formatRupeeInput('1500000')).toBe('15,00,000');
    expect(toRupees('15,00,000')).toBe(1500000);
    expect(toRupees('')).toBe(0);
  });
});

describe('company contact configuration', () => {
  it('hides every field that is unset, malformed or still a placeholder', () => {
    const c = parseContact({
      legalName: '[Registered company name]',
      contactPerson: 'TODO',
      address: '[Main square, City]',
      phone: '12345',
      whatsapp: 'not a number',
      email: 'someone@example.com',
      hours: '   ',
      grievanceOfficer: 'TBD',
      grievanceEmail: 'not-an-email',
    });
    expect(Object.values(c).every((v) => v === null)).toBe(true);
    expect(Object.values(parseContact({})).every((v) => v === null)).toBe(true);
  });
  it('normalises valid mobile, toll-free, WhatsApp and email values', () => {
    const c = parseContact({
      phone: '+91 98765-43210',
      whatsapp: '09876543210',
      email: ' Care@Test-Co.in ',
      hours: 'Mon to Sat,  10 am to 6 pm',
    });
    expect(c.phone).toEqual({ display: '+91 98765 43210', href: 'tel:+919876543210', tollFree: false });
    expect(c.whatsapp).toEqual({ display: '+91 98765 43210', href: 'https://wa.me/919876543210' });
    expect(c.email).toBe('care@test-co.in');
    expect(c.hours).toBe('Mon to Sat, 10 am to 6 pm');
    expect(parseContact({ phone: '1800 123 4567' }).phone).toEqual({
      display: '1800 1234567',
      href: 'tel:18001234567',
      tollFree: true,
    });
  });
  it('ships no hardcoded contact details in the default configuration', () => {
    expect(SITE.name).toBe('DeepFinServ');
    expect({
      legalName: SITE.legalName,
      contactPerson: SITE.contactPerson,
      address: SITE.address,
      phone: SITE.phone,
      whatsapp: SITE.whatsapp,
      email: SITE.email,
      hours: SITE.hours,
      grievanceOfficer: SITE.grievanceOfficer,
      grievanceEmail: SITE.grievanceEmail,
    }).toEqual({
      legalName: null,
      contactPerson: null,
      address: null,
      phone: null,
      whatsapp: null,
      email: null,
      hours: null,
      grievanceOfficer: null,
      grievanceEmail: null,
    });
    expect(JSON.stringify(SITE)).not.toMatch(/tel:|mailto:|wa\.me\/|@deepfinserv|\b[6-9]\d{9}\b/i);
  });
});

describe('SEO', () => {
  it('gives every page a canonical URL and a title without duplicate brand suffix', () => {
    const m = pageMetadata({ title: 'Personal Loan', description: 'd', path: '/loans/personal-loan' });
    expect(m.alternates?.canonical).toContain('/loans/personal-loan');
    expect(String(m.title)).toContain('Personal Loan');
    const b = pageMetadata({ title: 'Blog | DeepFinServ', description: 'd', path: '/blog' });
    expect(String(b.title)).toBe('Blog');
  });
  it('builds breadcrumbs with positions', () => {
    const b = breadcrumbLd([
      { name: 'Home', path: '/' },
      { name: 'Loans', path: '/loans' },
    ]);
    expect(b.itemListElement.map((i: { position: number }) => i.position)).toEqual([1, 2]);
  });
  it('lists every product page in the sitemap and keeps private areas out', async () => {
    const entries = await sitemap();
    const urls = entries.map((e) => e.url);
    for (const p of PRODUCT_LIST) expect(urls.some((u) => u.endsWith(`/loans/${p.slug}`))).toBe(true);
    expect(urls.some((u) => /\/(apply|admin|seo|credit-score)/.test(u))).toBe(false);
    const r = robots();
    const rules = Array.isArray(r.rules) ? r.rules : [r.rules];
    expect(JSON.stringify(rules)).toContain('/admin');
    expect(JSON.stringify(rules)).toContain('/seo');
  });
  it('escapes HTML and blocks unsafe links in markdownToHtml', () => {
    const out = markdownToHtml(
      '<script>alert(1)</script> [ok](/loans/personal-loan) [bad1](javascript:alert(1)) [bad2](//evil.example/a)',
    );
    expect(out).not.toContain('<script>');
    expect(out).toContain('href="/loans/personal-loan"');
    expect(out).not.toContain('href="javascript:');
    expect(out).not.toContain('href="//evil.example');
  });
});
