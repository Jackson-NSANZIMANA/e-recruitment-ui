// ╔══════════════════════════════════════════════════════════════╗
// ║  GENERATED FILE — DO NOT EDIT BY HAND.                       ║
// ║                                                              ║
// ║  Source:   openapi/background-vetting-service.yaml           ║
// ║  Producer: pnpm --filter @usrp/contracts generate             ║
// ║  Backend:  7b7e6ea1cd00861956396e8a057645326da3df82          ║
// ║                                                              ║
// ║  Edits here are erased on the next generate, and `verify`     ║
// ║  fails on any diff between committed and regenerated output,  ║
// ║  so a hand edit is a red build rather than a silent           ║
// ║  divergence. Change openapi/background-vetting-service.yaml instead.║
// ╚══════════════════════════════════════════════════════════════╝

//
// USRP background-vetting-service
//
// Route table (method, path, auth kinds, reach):
//   GET  /health                                        none               service-internal
//   GET  /ready                                         none               service-internal
//   POST /v1/clearance/precheck                         system             service-internal
//
// `z.strictObject()` on every closed object is intentional: an unexpected key means
// the wire grew a field this package has never read, and that is the drift this
// whole package exists to catch. It should fail loudly, in development, on the
// first response that carries it.

import { z } from 'zod';

export const ClearancePrecheckOkSchema = z
  .strictObject({
    "outcome": z.enum(['REQUIRED', 'NOT_REQUIRED', 'VERIFIED', 'VERIFIED_CONTENT_REVIEW', 'REVIEW_REQUIRED', 'MALFORMED', 'NOT_MATCHED', 'NOT_VALID', 'WRONG_TYPE', 'EXPIRED']),
  });

export const ClearancePrecheckRequestSchema = z
  .strictObject({
    "applicantId": z.string().guid(),
    "campaignCode": z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
    "category": z.string(),
    "clearanceCertificateNumber": z.string().min(1).max(64).optional(),
  });

/**
 * Every operation on this service, with the schema for each documented status.
 * A status ABSENT from a map is a status this package is not documented to
 * return on that route — treat receiving one as a contract breach worth
 * reporting, not as an unknown to swallow.
 */
export const backgroundVettingServiceOperations = {
  "vettingHealth": {
    method: "GET",
    path: "/health",
    auth: ["none"],
    reach: "service-internal",
    request: null,
    requestMediaType: null,
    query: [],
    responses: {
      "200": null,
    },
  },
  "vettingReady": {
    method: "GET",
    path: "/ready",
    auth: ["none"],
    reach: "service-internal",
    request: null,
    requestMediaType: null,
    query: [],
    responses: {
      "200": null,
      "503": null,
    },
  },
  "precheckClearanceCertificate": {
    method: "POST",
    path: "/v1/clearance/precheck",
    auth: ["system"],
    reach: "service-internal",
    request: ClearancePrecheckRequestSchema,
    requestMediaType: "application/json",
    query: [],
    responses: {
      "200": ClearancePrecheckOkSchema,
      "400": null,
      "401": null,
      "403": null,
      "404": null,
      "409": null,
      "503": null,
    },
  },
} as const;
