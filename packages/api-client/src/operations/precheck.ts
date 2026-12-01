// @usrp/api-client - the apply wizard's registry checks BEFORE submission (ADR-055).
//
// The subject is the applicant session. Both decide nothing and record nothing:
// the verdicts of record still come from the checks after submission. Neither is
// retried by the transport, because each calls a government registry; the
// citizen asks again.

import type { ApiClient } from '../transport.js';
import { ApiError } from '../errors.js';
import type { ApplicationCategory } from '@usrp/contracts';
import type { ClearancePrecheckOutcome, EducationPrecheckOutcome, PrecheckResponse } from '../wire.js';

const EDUCATION: ReadonlySet<string> = new Set(['PASSED', 'REVIEW_REQUIRED', 'RESULTS_NOT_PUBLISHED', 'NOT_MATCHED', 'REQUIREMENT_NOT_MET']);
const CLEARANCE: ReadonlySet<string> = new Set(['REQUIRED', 'NOT_REQUIRED', 'VERIFIED', 'VERIFIED_CONTENT_REVIEW', 'REVIEW_REQUIRED', 'MALFORMED', 'NOT_MATCHED', 'NOT_VALID', 'WRONG_TYPE', 'EXPIRED']);

/** An answer outside the closed list is a contract break, never something to render. */
function closed<O extends string>(body: unknown, allowed: ReadonlySet<string>): O {
  const outcome = body !== null && typeof body === 'object' ? (body as { outcome?: unknown }).outcome : undefined;
  if (typeof outcome !== 'string' || !allowed.has(outcome)) {
    throw new ApiError({ kind: 'malformed', detail: 'precheck outcome outside its closed list' }, 'The check answered outside its contract.');
  }
  return outcome as O;
}

export interface PrecheckBase {
  readonly campaignCode: string;
  readonly category: ApplicationCategory;
}

export async function precheckMyEducation(
  client: ApiClient,
  input: PrecheckBase & { readonly nesaIndexNumber: string },
): Promise<EducationPrecheckOutcome> {
  const body = await client.call<PrecheckResponse<EducationPrecheckOutcome>>('precheckMyEducation', { body: input });
  return closed<EducationPrecheckOutcome>(body, EDUCATION);
}

/** Without `clearanceCertificateNumber`: only whether this campaign asks this category for a certificate. */
export async function precheckMyClearance(
  client: ApiClient,
  input: PrecheckBase & { readonly clearanceCertificateNumber?: string },
): Promise<ClearancePrecheckOutcome> {
  const body = await client.call<PrecheckResponse<ClearancePrecheckOutcome>>('precheckMyClearance', { body: input });
  return closed<ClearancePrecheckOutcome>(body, CLEARANCE);
}
