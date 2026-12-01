// @usrp/api-client - TanStack Query hooks for the wizard's checks before submission (ADR-055)

import { useMutation, useQuery, type UseMutationResult, type UseQueryResult } from '@tanstack/react-query';
import type { ApiClient } from '../transport.js';
import { precheckKeys } from '../keys.js';
import { precheckMyClearance, precheckMyEducation, type PrecheckBase } from '../operations/precheck.js';
import type { ClearancePrecheckOutcome, EducationPrecheckOutcome } from '../wire.js';

/** Check a NESA index. A mutation: the citizen presses Check, and nothing is cached (the number can change). */
export function usePrecheckMyEducation(
  client: ApiClient,
): UseMutationResult<EducationPrecheckOutcome, Error, PrecheckBase & { readonly nesaIndexNumber: string }> {
  return useMutation({ mutationFn: (input) => precheckMyEducation(client, input) });
}

/** Check an Irembo certificate number. A mutation, for the same reason. */
export function usePrecheckMyClearance(
  client: ApiClient,
): UseMutationResult<ClearancePrecheckOutcome, Error, PrecheckBase & { readonly clearanceCertificateNumber: string }> {
  return useMutation({ mutationFn: (input) => precheckMyClearance(client, input) });
}

/**
 * Does this campaign ask this category for a criminal-record certificate? Asked without a number
 * (Irembo is not called); the answer is REQUIRED or NOT_REQUIRED. Not retried: a failure shows
 * the step, and the check after submission still applies.
 */
export function useClearanceRequirement(
  client: ApiClient,
  input: PrecheckBase | null,
): UseQueryResult<ClearancePrecheckOutcome> {
  return useQuery({
    queryKey: precheckKeys.clearanceRequired(input?.campaignCode ?? '', input?.category ?? ''),
    queryFn: () => precheckMyClearance(client, input as PrecheckBase),
    enabled: input !== null,
    staleTime: 5 * 60_000,
    retry: false,
  });
}
