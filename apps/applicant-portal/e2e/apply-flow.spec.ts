import { expect, test, type Page, type Route } from '@playwright/test';
import { checkCertificate, checkNesaIndex, mockRegistryChecks, next, type RegistryCalls } from './registry-checks';

/**
 * Campaign-bound filing (ADR-027, ADR-030) over the real bundle, with the edge
 * intercepted. Proves the wizard names the chosen campaign, never sends an
 * agency or identity, keeps one Idempotency-Key across a retry of the same
 * intent, and renders the replay, duplicate and key-reuse answers distinctly.
 * The NESA index and the Irembo certificate are checked before submission
 * (ADR-055); the certificate number is attached after filing, never sent in it.
 */
const APP = '33333333-3333-4333-8333-333333333333';
const CAMPAIGN = {
  publicCode: 'RDF-2026',
  campaignLabel: 'RDF 2026 general enlistment',
  agency: 'RDF',
  status: 'REGISTRATION_OPEN',
  registrationOpensAt: '2026-10-01T00:00:00.000Z',
  registrationClosesAt: '2099-11-30T00:00:00.000Z',
  examinationStartDate: '2099-12-10',
  examinationEndDate: '2099-12-20',
  targetCategories: ['GENERAL_ENLISTMENT'],
  targetDistricts: ['GASABO'],
  allowsWalkIn: true,
  contactPhoneNumbers: null,
  contactWebsite: null,
};
const FILED = { status: 'SUBMITTED', applicationId: APP, processingCode: 'RDF-10001', agency: 'RDF' };

const CERTIFICATE = 'S9900000000013ZZL'; // synthetic: the observed shape, no real certificate

async function mockEdge(page: Page): Promise<RegistryCalls> {
  // Pin the language: these specs prove the flow, not the host machine's locale.
  await page.addInitScript(() => window.localStorage.setItem('usrp_lang', 'en'));
  await page.route('**/edge/v1/session', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ kind: 'applicant', idleExpiresAt: '2099-01-01T00:00:00.000Z', absoluteExpiresAt: '2099-01-02T00:00:00.000Z' }),
    }),
  );
  await page.route('**/edge/v1/campaigns', (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ campaigns: [CAMPAIGN] }) })
      : route.fulfill({ status: 405 }),
  );
  // This campaign asks for a criminal-record certificate, and Irembo vouches for the one given.
  return mockRegistryChecks(page, { requirement: { status: 200, body: { outcome: 'REQUIRED' } } });
}

async function walkToReview(page: Page): Promise<void> {
  await page.goto('/apply');
  await page.getByRole('button', { name: /apply to this recruitment/i }).click({ timeout: 15_000 });
  await page.getByLabel(/recruitment category/i).click();
  await page.getByText('RDF general enlistment', { exact: true }).click();
  await page.getByRole('button', { name: /^next$/i }).click();
  await checkNesaIndex(page, 'RW2026/1001');
  await expect(page.getByTestId('nesa-precheck-result')).toContainText(/NESA confirms these are your results/i);
  await next(page);
  await checkCertificate(page, CERTIFICATE);
  await expect(page.getByTestId('certificate-precheck-result')).toContainText(/Irembo confirms this certificate is yours/i);
  await next(page);
  await page.getByRole('button', { name: /i agree/i }).click();
  await expect(page.getByTestId('review-results')).toContainText(/confirmed/i);
  await expect(page.getByTestId('review-certificate')).toContainText(/confirmed/i);
}

const submit = (page: Page): Promise<void> => page.getByRole('button', { name: /submit application/i }).click();

test('a retry of the same intent reuses the key and is shown as a replay, not a second filing', async ({ page }) => {
  await mockEdge(page);
  const keys: string[] = [];
  const bodies: unknown[] = [];
  await page.route('**/edge/v1/me/applications', async (route: Route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    keys.push(route.request().headers()['idempotency-key'] ?? '');
    bodies.push(route.request().postDataJSON());
    // The first response is lost on the wire; the browser never sees it.
    if (keys.length === 1) return route.abort('connectionreset');
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'Idempotency-Replayed': 'true' },
      body: JSON.stringify(FILED),
    });
  });

  await walkToReview(page);
  await submit(page);
  await expect(page.getByText(/application could not be submitted|offline|connection/i).first()).toBeVisible({ timeout: 15_000 });
  await submit(page);

  await expect(page.getByText(/application already received/i)).toBeVisible({ timeout: 15_000 });
  // The replay says it was not filed twice and still gives the code to keep.
  await expect(page.getByTestId('submission-confirmation')).toContainText(/not filed twice.*RDF-10001/i);
  expect(keys).toHaveLength(2); // one request per click: the client never retries a write itself
  expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/i);
  expect(keys[1]).toBe(keys[0]);
  // The filing carries no certificate number: the check before submission records nothing.
  expect(bodies[0]).toEqual({ category: 'GENERAL_ENLISTMENT', campaignCode: 'RDF-2026', nesaIndexNumber: 'RW2026/1001' });
});

test('ALREADY_APPLIED points the citizen at the existing application', async ({ page }) => {
  await mockEdge(page);
  await page.route('**/edge/v1/me/applications', (route) =>
    route.request().method() !== 'POST'
      ? route.fallback()
      : route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ status: 'ALREADY_APPLIED', applicationId: APP, processingCode: 'RDF-10001' }) }),
  );

  await walkToReview(page);
  await submit(page);
  await expect(page.getByText(/already_applied — application already exists/i)).toBeVisible({ timeout: 15_000 });
});

test('KEY_REUSED offers a new attempt, and the new attempt carries a new key', async ({ page }) => {
  const registry = await mockEdge(page);
  const attached: unknown[] = [];
  await page.route('**/edge/v1/me/applications/clearance-certificate', (route) => {
    attached.push(route.request().postDataJSON());
    return route.fulfill({ status: 202, contentType: 'application/json', body: JSON.stringify({ applicationId: APP, outcome: 'ACCEPTED' }) });
  });
  const keys: string[] = [];
  await page.route('**/edge/v1/me/applications', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    keys.push(route.request().headers()['idempotency-key'] ?? '');
    return keys.length === 1
      ? route.fulfill({ status: 422, contentType: 'application/json', body: JSON.stringify({ error: 'KEY_REUSED' }) })
      : route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(FILED) });
  });

  await walkToReview(page);
  await submit(page);
  await page.getByRole('button', { name: /new attempt|start a new|try a new/i }).click({ timeout: 15_000 });
  await submit(page);

  await expect(page.getByText(/application received/i)).toBeVisible({ timeout: 15_000 });
  // The confirmation in plain words: the code to keep, then what happens next (checks, documents, QR + SMS).
  await expect(page.getByTestId('submission-confirmation')).toContainText(/has been received.*RDF-10001/i);
  await expect(page.getByText(/what happens next/i)).toBeVisible();
  await expect(page.getByText(/your exam QR code appears/i)).toBeVisible();
  await expect(page.locator('body')).not.toContainText(/backend|idempotency/i);
  expect(keys).toHaveLength(2);
  expect(keys[1]).not.toBe(keys[0]);
  // The certificate checked in the wizard is attached to the filed application, once.
  await expect(page.getByTestId('certificate-attach')).toContainText(/certificate number was sent/i);
  expect(attached).toEqual([{ applicationId: APP, clearanceCertificateNumber: CERTIFICATE }]);
  // The checks named the campaign and category the citizen chose, and the session is the subject.
  expect(registry.education).toEqual([{ campaignCode: 'RDF-2026', category: 'GENERAL_ENLISTMENT', nesaIndexNumber: 'RW2026/1001' }]);
  expect(registry.clearance).toEqual([
    { campaignCode: 'RDF-2026', category: 'GENERAL_ENLISTMENT' },
    { campaignCode: 'RDF-2026', category: 'GENERAL_ENLISTMENT', clearanceCertificateNumber: CERTIFICATE },
  ]);
});
