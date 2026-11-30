import AxeBuilder from '@axe-core/playwright';
import { expect as baseExpect, test, type Page } from '@playwright/test';
import { checkCertificate, checkNesaIndex, mockRegistryChecks, next, passNoCertificate, type RegistryAnswers } from './registry-checks';

// The first visit to a lazily compiled route in a dev server is slow; assertions wait for it.
const expect = baseExpect.configure({ timeout: 20_000 });
test.setTimeout(90_000);

/**
 * ADR-055: the NESA index and the Irembo certificate are checked BEFORE submission, over the real
 * bundle with the edge intercepted. A clear "no" blocks the wizard; an outage never does; a campaign
 * that asks no certificate shows no certificate field; a staff session in the browser is named as such.
 * Synthetic values only. This mocked spec cannot prove the registries agree; the backend's tests and
 * live selfchecks do.
 */
const CAMPAIGN = {
  publicCode: 'RDF-2026', campaignLabel: 'RDF 2026', agency: 'RDF', status: 'REGISTRATION_OPEN',
  registrationOpensAt: '2026-10-01T00:00:00.000Z', registrationClosesAt: '2099-11-30T00:00:00.000Z',
  examinationStartDate: '2099-12-10', examinationEndDate: '2099-12-20',
  targetCategories: ['GENERAL_ENLISTMENT'], targetDistricts: ['GASABO'],
  allowsWalkIn: true, contactPhoneNumbers: null, contactWebsite: null,
};
const CERTIFICATE = 'S9900000000013ZZL';
const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });

async function toEducation(page: Page, answers: RegistryAnswers = {}): Promise<void> {
  await page.addInitScript(() => window.localStorage.setItem('usrp_lang', 'en'));
  await page.route('**/edge/v1/session', (r) => r.fulfill(json({ kind: 'applicant', idleExpiresAt: '2099-01-01T00:00:00.000Z', absoluteExpiresAt: '2099-01-02T00:00:00.000Z' })));
  await page.route('**/edge/v1/campaigns', (r) => r.fulfill(json({ campaigns: [CAMPAIGN] })));
  await page.route('**/edge/v1/campaigns/detail*', (r) => r.fulfill(json({ campaign: CAMPAIGN })));
  await mockRegistryChecks(page, answers);
  await page.goto('/apply');
  await page.getByRole('button', { name: /apply to this recruitment/i }).click({ timeout: 15_000 });
  await page.getByLabel(/recruitment category/i).click();
  await page.getByText('RDF general enlistment', { exact: true }).click();
  await next(page);
  await expect(page.getByLabel(/nesa index number/i)).toBeVisible();
}

async function noSeriousViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  const bad = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(bad.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

test('an index that is not the applicant\'s blocks the wizard, and a corrected one is checked again', async ({ page }) => {
  let answer: unknown = { outcome: 'NOT_MATCHED' };
  await toEducation(page);
  // Registered after the helper's default: Playwright asks the most recently registered route first.
  await page.route('**/edge/v1/me/precheck/education', (r) => r.fulfill(json(answer)));
  await checkNesaIndex(page, 'RW2026/9999');
  await expect(page.getByTestId('nesa-precheck-result')).toContainText(/could not find results for this number in your name/i);
  await expect(page.getByRole('button', { name: /^next$/i })).toHaveCount(0);
  await noSeriousViolations(page);

  // The citizen corrects the number: the old answer goes away and the new one is asked for.
  answer = { outcome: 'PASSED' };
  await checkNesaIndex(page, 'RW2026/1001');
  await expect(page.getByTestId('nesa-precheck-result')).toContainText(/NESA confirms these are your results/i);
  await next(page);
  await passNoCertificate(page);
  await expect(page.getByRole('button', { name: /i agree/i })).toBeVisible();
});

test('results that do not meet the campaign block the wizard', async ({ page }) => {
  await toEducation(page, { education: { status: 200, body: { outcome: 'REQUIREMENT_NOT_MET' } } });
  await checkNesaIndex(page, 'RW2026/1001');
  await expect(page.getByTestId('nesa-precheck-result')).toContainText(/do not meet what this campaign asks for/i);
  await expect(page.getByRole('button', { name: /^next$/i })).toHaveCount(0);
});

test('a NESA outage is never a verdict: the citizen is told, and may go on', async ({ page }) => {
  await toEducation(page, { education: { status: 503, body: { error: 'NESA_UNAVAILABLE' } } });
  await checkNesaIndex(page, 'RW2026/1001');
  await expect(page.getByTestId('nesa-precheck-result')).toContainText(/could not reach NESA right now/i);
  await next(page);
  await passNoCertificate(page);
  await page.getByRole('button', { name: /i agree/i }).click();
  await expect(page.getByTestId('review-results')).toContainText(/checked after you apply/i);
});

test('a required certificate is checked with Irembo; one that is not the applicant\'s blocks, an officer-read one passes', async ({ page }) => {
  let answer: unknown = { outcome: 'NOT_MATCHED' };
  await toEducation(page, { requirement: { status: 200, body: { outcome: 'REQUIRED' } } });
  await page.route('**/edge/v1/me/precheck/clearance', async (r) => {
    const body = r.request().postDataJSON() as { clearanceCertificateNumber?: string };
    return body.clearanceCertificateNumber === undefined ? r.fallback() : r.fulfill(json(answer));
  });
  await checkNesaIndex(page, 'RW2026/1001');
  await next(page);
  await expect(page.getByText(/This campaign asks for a criminal-record certificate/i)).toBeVisible();
  await checkCertificate(page, CERTIFICATE);
  await expect(page.getByTestId('certificate-precheck-result')).toContainText(/could not find a certificate with this number in your name/i);
  await expect(page.getByRole('button', { name: /^next$/i })).toHaveCount(0);
  await noSeriousViolations(page);

  answer = { outcome: 'VERIFIED_CONTENT_REVIEW' };
  await checkCertificate(page, `${CERTIFICATE.slice(0, 5)} ${CERTIFICATE.slice(5)}`);
  await expect(page.getByTestId('certificate-precheck-result')).toContainText(/An officer will read what it says/i);
  await next(page);
  await page.getByRole('button', { name: /i agree/i }).click();
  await expect(page.getByTestId('review-certificate')).toContainText(/an officer will look at it/i);
});

test('an Irembo outage is never a verdict: the citizen is told, and may go on', async ({ page }) => {
  await toEducation(page, {
    requirement: { status: 200, body: { outcome: 'REQUIRED' } },
    certificate: { status: 503, body: { error: 'IREMBO_UNAVAILABLE' } },
  });
  await checkNesaIndex(page, 'RW2026/1001');
  await next(page);
  await checkCertificate(page, CERTIFICATE);
  await expect(page.getByTestId('certificate-precheck-result')).toContainText(/could not reach Irembo right now/i);
  await next(page);
  await page.getByRole('button', { name: /i agree/i }).click();
  await expect(page.getByTestId('review-certificate')).toContainText(/checked after you apply/i);
});

test('a campaign that asks no certificate shows no certificate field', async ({ page }) => {
  await toEducation(page);
  await checkNesaIndex(page, 'RW2026/1001');
  await next(page);
  await expect(page.getByTestId('certificate-not-required')).toContainText(/does not ask you for a criminal-record certificate/i);
  await expect(page.getByLabel(/application number of your criminal-record certificate/i)).toHaveCount(0);
  await next(page);
  await page.getByRole('button', { name: /i agree/i }).click();
  await expect(page.getByTestId('review-certificate')).toContainText(/not needed for this category/i);
});

test('a staff session in this browser is named as such, never as a NIDA or registry problem', async ({ page }) => {
  await toEducation(page, { education: { status: 403, body: { error: 'WRONG_SESSION_KIND' } } });
  await checkNesaIndex(page, 'RW2026/1001');
  await expect(page.getByTestId('nesa-precheck-result')).toContainText(/signed in to a staff account/i);
  await expect(page.getByRole('button', { name: /^next$/i })).toHaveCount(0);
});
