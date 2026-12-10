import { PRODUCT_LIST } from '@dk/shared';

/**
 * Central business and contact configuration for the public site.
 *
 * Nothing here is invented: every contact and identity field comes from a NEXT_PUBLIC_CONTACT_* build
 * variable (see apps/frontend/.env.example). A field that is missing, malformed or still a placeholder
 * resolves to `null`, and the UI hides it instead of showing a made-up value. NEXT_PUBLIC_* values are
 * compiled into the bundle, so they must be set when the frontend is built.
 */

export interface RawContactEnv {
  legalName?: string;
  contactPerson?: string;
  address?: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
  hours?: string;
  grievanceOfficer?: string;
  grievanceEmail?: string;
}

export interface PhoneContact {
  /** Human readable, e.g. "+91 98765 43210" or "1800 123 4567". */
  display: string;
  href: string;
  tollFree: boolean;
}

export interface WhatsAppContact {
  display: string;
  href: string;
}

export interface ContactConfig {
  legalName: string | null;
  contactPerson: string | null;
  address: string | null;
  phone: PhoneContact | null;
  whatsapp: WhatsAppContact | null;
  email: string | null;
  hours: string | null;
  grievanceOfficer: string | null;
  grievanceEmail: string | null;
}

/** Values that look like template text rather than real data are treated as "not configured". */
const PLACEHOLDER =
  /^\s*\[.*\]\s*$|\btodo\b|\btbd\b|\bplaceholder\b|\bchange[- ]?me\b|\bexample\.(com|org|net)\b/i;
const EMAIL = /^[^\s@<>"',;:()[\]\\]+@[^\s@<>"',;:()[\]\\]+\.[A-Za-z]{2,}$/;

function text(value: string | undefined, max: number): string | null {
  const v = value?.replace(/\s+/g, ' ').trim();
  if (!v || v.length > max || PLACEHOLDER.test(v)) return null;
  return v;
}

function email(value: string | undefined): string | null {
  const v = text(value, 120);
  return v && EMAIL.test(v) ? v.toLowerCase() : null;
}

/** Strips +91 / 91 / 0 prefixes and separators; returns digits only. */
function indianDigits(value: string): string {
  let d = value.replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d;
}

function mobile(value: string | undefined): string | null {
  const v = text(value, 30);
  if (!v) return null;
  const d = indianDigits(v);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

function phone(value: string | undefined): PhoneContact | null {
  const v = text(value, 30);
  if (!v) return null;
  const d = indianDigits(v);
  if (/^[6-9]\d{9}$/.test(d)) {
    return { display: `+91 ${d.slice(0, 5)} ${d.slice(5)}`, href: `tel:+91${d}`, tollFree: false };
  }
  if (/^1800\d{6,7}$/.test(d)) {
    return { display: `${d.slice(0, 4)} ${d.slice(4)}`, href: `tel:${d}`, tollFree: true };
  }
  return null;
}

/** Pure parser, exported so tests can exercise validation without touching process.env. */
export function parseContact(raw: RawContactEnv): ContactConfig {
  const wa = mobile(raw.whatsapp);
  return {
    legalName: text(raw.legalName, 120),
    contactPerson: text(raw.contactPerson, 80),
    address: text(raw.address, 300),
    phone: phone(raw.phone),
    whatsapp: wa ? { display: `+91 ${wa.slice(0, 5)} ${wa.slice(5)}`, href: `https://wa.me/91${wa}` } : null,
    email: email(raw.email),
    hours: text(raw.hours, 80),
    grievanceOfficer: text(raw.grievanceOfficer, 80),
    grievanceEmail: email(raw.grievanceEmail),
  };
}

// Each variable is referenced literally so Next can inline it into the client bundle.
const contact = parseContact({
  legalName: process.env.NEXT_PUBLIC_LEGAL_ENTITY_NAME,
  contactPerson: process.env.NEXT_PUBLIC_CONTACT_PERSON,
  address: process.env.NEXT_PUBLIC_CONTACT_ADDRESS,
  phone: process.env.NEXT_PUBLIC_CONTACT_PHONE,
  whatsapp: process.env.NEXT_PUBLIC_CONTACT_WHATSAPP,
  email: process.env.NEXT_PUBLIC_CONTACT_EMAIL,
  hours: process.env.NEXT_PUBLIC_BUSINESS_HOURS,
  grievanceOfficer: process.env.NEXT_PUBLIC_GRIEVANCE_OFFICER_NAME,
  grievanceEmail: process.env.NEXT_PUBLIC_GRIEVANCE_EMAIL,
});

export const SITE = {
  /** Brand name as already used across the site. */
  name: 'DeepFinCorp',
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, ''),
  description:
    'Compare loan offers from banks and NBFCs with one application. Free help from a DeepFinCorp loan expert until disbursal.',
  ...contact,
} as const;

/** True when at least one direct customer contact channel is configured. */
export const HAS_DIRECT_CONTACT = Boolean(SITE.phone || SITE.whatsapp || SITE.email);

export const NAV = [
  { href: '/loans', label: 'Loans' },
  { href: '/calculators/emi', label: 'Calculators' },
  // { href: '/credit-score', label: 'CIBIL Score' }, // Temporarily disabled
  { href: '/loans/credit-cards', label: 'Credit Cards' },
  { href: '/blog', label: 'Blog' },
  { href: '/partner', label: 'Become a partner' },
] as const;

export const FOOTER_PRODUCTS = PRODUCT_LIST.map((p) => ({ href: `/loans/${p.slug}`, label: p.name }));
