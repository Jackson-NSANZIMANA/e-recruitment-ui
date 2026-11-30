import { expect, type Page, type Route } from '@playwright/test';
import { fillAndHold } from './wizard-input';

/**
 * The wizard's registry checks before submission (ADR-055), for specs that walk the wizard.
 *
 * The edge is intercepted like every other route in these specs. By default the NESA index is
 * PASSED and the campaign asks NO certificate, so a spec about something else walks through
 * both steps in two presses each. A spec about the checks passes its own answers.
 */
export interface RegistryAnswers {
  /** The NESA answer (`{ outcome }`), or an HTTP failure. */
  readonly education?: { readonly status: number; readonly body: unknown };
  /** The answer to "is a certificate required?" (asked without a number). */
  readonly requirement?: { readonly status: number; readonly body: unknown };
  /** The answer to a certificate number. */
  readonly certificate?: { readonly status: number; readonly body: unknown };
}

export interface RegistryCalls {
  readonly education: unknown[];
  readonly clearance: unknown[];
}

export async function mockRegistryChecks(page: Page, answers: RegistryAnswers = {}): Promise<RegistryCalls> {
  const calls: RegistryCalls = { education: [], clearance: [] };
  const reply = (route: Route, answer: { status: number; body: unknown }): Promise<void> =>
    route.fulfill({ status: answer.status, contentType: 'application/json', body: JSON.stringify(answer.body) });
  await page.route('**/edge/v1/me/precheck/education', (route) => {
    calls.education.push(route.request().postDataJSON());
    return reply(route, answers.education ?? { status: 200, body: { outcome: 'PASSED' } });
  });
  await page.route('**/edge/v1/me/precheck/clearance', (route) => {
    const body = route.request().postDataJSON() as { clearanceCertificateNumber?: string };
    calls.clearance.push(body);
    if (body.clearanceCertificateNumber === undefined) {
      return reply(route, answers.requirement ?? { status: 200, body: { outcome: 'NOT_REQUIRED' } });
    }
    return reply(route, answers.certificate ?? { status: 200, body: { outcome: 'VERIFIED' } });
  });
  return calls;
}

/** Type the index and check it with NESA; returns once the answer is on screen. */
export async function checkNesaIndex(page: Page, value: string): Promise<void> {
  const field = page.getByLabel(/nesa index number/i);
  await fillAndHold(field, value);
  await field.blur();
  await page.getByRole('button', { name: /check my results/i }).click();
  await expect(page.getByTestId('nesa-precheck-result')).toBeVisible({ timeout: 15_000 });
}

/** Leave a step whose answer lets the citizen go on. */
export async function next(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^next$/i }).click();
}

/** The certificate step when the campaign asks none: read the notice, go on. */
export async function passNoCertificate(page: Page): Promise<void> {
  await expect(page.getByTestId('certificate-not-required')).toBeVisible({ timeout: 15_000 });
  await next(page);
}

/** Type the certificate number and check it with Irembo; returns once the answer is on screen. */
export async function checkCertificate(page: Page, value: string): Promise<void> {
  const field = page.getByLabel(/application number of your criminal-record certificate/i);
  await fillAndHold(field, value);
  await field.blur();
  await page.getByRole('button', { name: /verify with irembo/i }).click();
  await expect(page.getByTestId('certificate-precheck-result')).toBeVisible({ timeout: 15_000 });
}

/**
 * The LIVE sandbox walk (no interception): the real checks answer. The index is checked with NESA;
 * the certificate step is passed whichever way the campaign answers. A campaign that asks for a
 * certificate needs the persona's number; without one the walk fails here, by name.
 */
export async function passLiveChecks(page: Page, nesa: string | null, certificate: string | null): Promise<void> {
  if (nesa !== null) {
    await checkNesaIndex(page, nesa);
    await expect(page.getByRole('button', { name: /^next$/i }), 'the NESA check lets this persona go on').toBeVisible({ timeout: 30_000 });
  }
  await next(page);
  const notRequired = page.getByTestId('certificate-not-required');
  const field = page.getByLabel(/application number of your criminal-record certificate/i);
  await expect(notRequired.or(field)).toBeVisible({ timeout: 30_000 });
  if (await notRequired.isVisible()) {
    await next(page);
    return;
  }
  if (certificate === null) throw new Error('this campaign asks for a criminal-record certificate and the persona has no number');
  await checkCertificate(page, certificate);
  await expect(page.getByRole('button', { name: /^next$/i }), 'the Irembo check lets this persona go on').toBeVisible({ timeout: 30_000 });
  await next(page);
}
