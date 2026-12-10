import { expect, test, type Page } from '@playwright/test';
import { applicantOne, applicantTwo, callbackRequester, mobile } from './data';

/** Capture the code the test-mode API returns from /otp/send. */
async function sendOtp(page: Page, click: () => Promise<void>) {
  const res = page.waitForResponse((r) => r.url().includes('/otp/send') && r.request().method() === 'POST');
  await click();
  const body = (await (await res).json()) as { devCode?: string };
  expect(body.devCode, 'API must run with OTP_ECHO=true').toMatch(/^\d{6}$/);
  return body.devCode!;
}

test('apply: request, verify, offers, details, done', async ({ page }) => {
  await page.goto('/apply?product=personal-loan');
  await page.getByLabel('How much do you need?').fill('500000');
  await page.getByLabel('Monthly take-home salary').fill('80000');
  await page.getByRole('button', { name: 'Continue' }).click();

  await page.getByLabel('Mobile number').fill(mobile());
  await page.getByRole('checkbox').check();
  const code = await sendOtp(page, () => page.getByRole('button', { name: 'Send code' }).click());
  await page.locator('input[inputmode="numeric"]').last().fill(code);
  await page.getByRole('button', { name: 'Verify and see offers' }).click();

  await expect(page.getByText(/best match/i).first()).toBeVisible();
  await page.getByRole('button', { name: 'Choose this offer' }).first().click();

  await page.getByLabel('Full name (as on PAN)').fill(applicantOne.name);
  await page.getByLabel('Date of birth').fill(applicantOne.dob);
  await page.getByLabel('PAN', { exact: true }).fill(applicantOne.pan);
  await page.getByLabel('Email').fill(applicantOne.email);
  await page.getByLabel('Company you work for').fill(applicantOne.company);
  await page.getByLabel('Pincode').fill(applicantOne.pincode);
  await page.getByLabel('City').fill(applicantOne.city);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Submit application' }).click();

  await expect(page.getByText(/DK\d{2}[A-Z2-9]{8}/)).toBeVisible();
});

test('apply home loan: request, verify, offers, details, done', async ({ page }) => {
  await page.goto('/apply?product=home-loan');
  await page.getByLabel('How much do you need?').fill('2500000');
  await page.getByLabel('Monthly take-home salary').fill('120000');
  await page.getByRole('button', { name: 'Continue' }).click();

  await page.getByLabel('Mobile number').fill(mobile());
  await page.getByRole('checkbox').check();
  const code = await sendOtp(page, () => page.getByRole('button', { name: 'Send code' }).click());
  await page.locator('input[inputmode="numeric"]').last().fill(code);
  await page.getByRole('button', { name: 'Verify and see offers' }).click();

  await expect(page.getByText(/best match/i).first()).toBeVisible();
  await page.getByRole('button', { name: 'Choose this offer' }).first().click();

  await page.getByLabel('Full name (as on PAN)').fill(applicantTwo.name);
  await page.getByLabel('Date of birth').fill(applicantTwo.dob);
  await page.getByLabel('PAN', { exact: true }).fill(applicantTwo.pan);
  await page.getByLabel('Email').fill(applicantTwo.email);
  await page.getByLabel('Company you work for').fill(applicantTwo.company);
  await page.getByLabel('Pincode').fill(applicantTwo.pincode);
  await page.getByLabel('City').fill(applicantTwo.city);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Submit application' }).click();

  await expect(page.getByText(/DK\d{2}[A-Z2-9]{8}/)).toBeVisible();
});

test('credit score: displays paused notice without faking live bureau fetch', async ({ page }) => {
  await page.goto('/credit-score');
  await expect(page.getByRole('heading', { name: /credit score check paused/i })).toBeVisible();
  await expect(page.getByRole('link', { name: /compare loan offers/i })).toHaveAttribute('href', '/apply');
});

test.skip('credit score: bureau submission flow (BLOCKED — form intentionally paused in ScoreFlow.tsx)', async ({
  page,
}) => {
  await page.goto('/credit-score');
  await page.getByLabel('Full name (as on PAN)').fill(applicantOne.name);
  await page.getByLabel('PAN', { exact: true }).fill(applicantOne.pan);
  await page.getByLabel('Mobile number').fill(mobile());
  await page.getByRole('checkbox').check();
  const code = await sendOtp(page, () => page.getByRole('button', { name: 'Get my free score' }).click());
  await page.locator('input[inputmode="numeric"]').last().fill(code);
  await page.getByRole('button', { name: 'Verify and continue' }).click();
  await expect(page.getByText(/CS\d{2}[A-Z2-9]{8}/)).toBeVisible();
});

test('calculators: EMI formula and indicative eligibility disclaimer render accurately', async ({ page }) => {
  await page.goto('/calculators/emi');
  await expect(page.getByText('₹16,251')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Year 1' })).toBeVisible();

  await page.goto('/calculators/eligibility');
  await expect(page.getByText(/50% fixed obligation to income ratio/i)).toBeVisible();
});

test('responsive 320px: product tabs wrap cleanly without horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/loans/personal-loan');
  const docWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(docWidth).toBeLessThanOrEqual(320);
  const faqsTab = page.getByRole('tab', { name: 'FAQs' });
  await faqsTab.click();
  await expect(faqsTab).toHaveAttribute('aria-selected', 'true');
});

test('callback form saves and confirms', async ({ page }) => {
  await page.goto('/contact');
  await page.getByLabel(/name/i).first().fill(callbackRequester.name);
  await page
    .getByLabel(/mobile/i)
    .first()
    .fill(mobile());
  await page.getByLabel(/city/i).first().fill(callbackRequester.city);
  await page
    .getByRole('button', { name: /call me|request|submit/i })
    .first()
    .click();
  await expect(
    page
      .getByRole('status')
      .or(page.getByText(/we will call|we'll call|thank/i))
      .first(),
  ).toBeVisible();
});
