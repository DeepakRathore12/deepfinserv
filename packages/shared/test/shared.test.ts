import { describe, expect, it } from 'vitest';
import {
  balanceTransfer,
  buildDefaultPageDocument,
  computeOffers,
  dobSchema,
  emi,
  eligibleAmount,
  mobileSchema,
  pageDocumentSchema,
  panSchema,
  prepayment,
  rupeesSchema,
  yearlySchedule,
  type RateCardInput,
} from '../src';

describe('finance', () => {
  it('matches the standard EMI formula', () => {
    expect(Math.round(emi(500000, 10.49, 36))).toBe(16249);
    expect(emi(120000, 0, 12)).toBe(10000);
    expect(Math.round(emi(10000, 6, 6))).toBe(1696);
    expect(Math.round(emi(50000000, 30, 360))).toBe(1250172);
    expect(emi(0, 10, 12)).toBe(0);
    expect(emi(500000, 10, 0)).toBe(0);
  });
  it('schedule pays off the loan', () => {
    const rows = yearlySchedule(500000, 11, 36);
    expect(rows).toHaveLength(3);
    expect(rows.at(-1)!.balance).toBeLessThan(1);
    const paid = rows.reduce((s, r) => s + r.principalPaid, 0);
    expect(Math.round(paid)).toBe(500000);
  });
  it('balance transfer flags when fees cancel savings', () => {
    expect(balanceTransfer(2500000, 9.5, 8.5, 180, 0.5).worthIt).toBe(true);
    expect(balanceTransfer(500000, 9.0, 8.95, 12, 2).worthIt).toBe(false);
  });
  it('prepayment shortens tenure and saves interest', () => {
    const r = prepayment(2000000, 9, 180, 200000);
    expect(r.monthsSaved).toBeGreaterThan(20);
    expect(r.interestSaved).toBeGreaterThan(0);
  });
  it('eligibility uses half of income minus existing EMIs', () => {
    expect(eligibleAmount(60000, 5000, 10.5, 60).affordableEmi).toBe(25000);
    expect(eligibleAmount(20000, 15000, 10.5, 60).amount).toBe(0);
    expect(eligibleAmount(0, 0, 10.5, 60).amount).toBe(0);
  });
});

describe('validation', () => {
  it('accepts valid and rejects invalid mobiles', () => {
    expect(mobileSchema.safeParse('9876543210').success).toBe(true);
    expect(mobileSchema.safeParse('5876543210').success).toBe(false);
    expect(mobileSchema.safeParse('98765').success).toBe(false);
  });
  it('normalises PAN case', () => {
    expect(panSchema.parse('abcde1234f')).toBe('ABCDE1234F');
    expect(panSchema.safeParse('ABCD1234F').success).toBe(false);
  });
  it('parses formatted rupee strings and rejects invalid decimals/text', () => {
    expect(rupeesSchema(10000, 1e8, 'x').parse('5,00,000')).toBe(500000);
    expect(rupeesSchema(10000, 1e8, 'x').parse('50000.50')).toBe(50001);
    expect(rupeesSchema(10000, 1e8, 'x').safeParse('900').success).toBe(false);
    expect(rupeesSchema(10000, 1e8, 'x').safeParse('-50000').success).toBe(false);
    expect(rupeesSchema(10000, 1e8, 'x').safeParse('abc').success).toBe(false);
  });
  it('validates DOB strictly without calendar rollover', () => {
    expect(dobSchema.safeParse('1990-02-28').success).toBe(true);
    expect(dobSchema.safeParse('1990-02-31').success).toBe(false);
    expect(dobSchema.safeParse('2020-01-01').success).toBe(false);
  });
});

const card = (o: Partial<RateCardInput>): RateCardInput => ({
  rateCardId: 'c',
  lenderId: 'l',
  lenderName: 'Lender',
  lenderType: 'private_bank',
  kfsUrl: null,
  aprMin: 10.5,
  aprMax: 18,
  processingFeePct: 1,
  minIncome: 25000,
  maxAmount: 4000000,
  minTenure: 12,
  maxTenure: 60,
  foirCap: null,
  ...o,
});

describe('offer rule v1', () => {
  const req = { amount: 500000, tenureMonths: 36, monthlyIncome: 60000 };
  it('marks the lowest-APR full-amount offer as best match', () => {
    const offers = computeOffers(req, [
      card({ rateCardId: 'a', aprMin: 11 }),
      card({ rateCardId: 'b', aprMin: 10.5 }),
    ]);
    expect(offers[0]!.rateCardId).toBe('b');
    expect(offers.filter((o) => o.bestMatch)).toHaveLength(1);
    expect(offers[0]!.matchReason).toMatch(/Lowest APR/);
  });
  it('drops cards the income does not meet', () => {
    expect(computeOffers({ ...req, monthlyIncome: 20000 }, [card({})])).toHaveLength(0);
  });
  it('caps the amount by income and flags lower amounts', () => {
    const [o] = computeOffers({ ...req, amount: 2000000, monthlyIncome: 40000 }, [card({})]);
    expect(o!.fullAmount).toBe(false);
    expect(o!.amount).toBeLessThan(2000000);
    expect(o!.bestMatch).toBe(false);
  });
  it('sorts by EMI when asked', () => {
    const offers = computeOffers(
      req,
      [card({ rateCardId: 'a', aprMin: 12 }), card({ rateCardId: 'b', aprMin: 10.5 })],
      'emi',
    );
    expect(offers[0]!.emi).toBeLessThanOrEqual(offers[1]!.emi);
  });
});

describe('page documents', () => {
  it('accepts seeded home and product defaults', () => {
    const home = buildDefaultPageDocument('/');
    expect(pageDocumentSchema.safeParse(home).success).toBe(true);
    expect(home.onPage.h1.length).toBeGreaterThan(10);
    expect(home.faqs!.length).toBeGreaterThan(0);

    const product = buildDefaultPageDocument('/loans/personal-loan');
    expect(pageDocumentSchema.safeParse(product).success).toBe(true);
    expect(product.onPage.h1).toBeTruthy();
    expect(product.seo.metaTitle).toBeTruthy();
  });
});

describe('landing pages', () => {
  it('builds paths and flags thin location bodies', async () => {
    const { buildLandingPath, landingBodyTooThin, landingPageWriteSchema, isReservedLandingRoot } =
      await import('../src/landing-page');
    expect(buildLandingPath('personal-loan', 'madhya-pradesh', 'indore')).toBe(
      'personal-loan/madhya-pradesh/indore',
    );
    expect(isReservedLandingRoot('loans')).toBe(true);
    expect(isReservedLandingRoot('personal-loan')).toBe(false);
    expect(landingBodyTooThin('<p>short</p>', true)).toBe(true);
    expect(landingBodyTooThin(`<p>${'Indore personal loan local guidance. '.repeat(20)}</p>`, true)).toBe(
      false,
    );
    const parsed = landingPageWriteSchema.safeParse({
      productId: '00000000-0000-4000-8000-000000000001',
      heading: 'Personal loan in Indore',
      path: 'personal-loan/madhya-pradesh/indore',
      mainDescription: '<p>Hello</p>',
    });
    expect(parsed.success).toBe(true);
    const xssLink = landingPageWriteSchema.safeParse({
      productId: '00000000-0000-4000-8000-000000000001',
      heading: 'Test',
      path: 'personal-loan/test',
      internalLinks: [{ label: 'Bad', href: 'javascript:alert(1)' }],
    });
    expect(xssLink.success).toBe(false);
    const protoRel = landingPageWriteSchema.safeParse({
      productId: '00000000-0000-4000-8000-000000000001',
      heading: 'Test',
      path: 'personal-loan/test',
      internalLinks: [{ label: 'Bad', href: '//evil.example/phish' }],
    });
    expect(protoRel.success).toBe(false);
  });
});
