// ╔══════════════════════════════════════════════════════════════╗
// ║  GENERATED FILE — DO NOT EDIT BY HAND.                       ║
// ║                                                              ║
// ║  Source:   openapi/background-vetting-service.yaml           ║
// ║  Producer: pnpm --filter @usrp/contracts generate             ║
// ║  Backend:  6584a1a160e5008c26c0c744b0988b7eb7cd58c5          ║
// ║                                                              ║
// ║  Edits here are erased on the next generate, and `verify`     ║
// ║  fails on any diff between committed and regenerated output,  ║
// ║  so a hand edit is a red build rather than a silent           ║
// ║  divergence. Change openapi/background-vetting-service.yaml instead.║
// ╚══════════════════════════════════════════════════════════════╝

//
// Types INFERRED FROM THE ZOD SCHEMAS, not written beside them. There is
// exactly one description of each wire shape in this package and this file is a
// projection of it.

import type { z } from 'zod';
import type {
  ClearancePrecheckOkSchema,
  ClearancePrecheckRequestSchema,
} from './background-vetting-service.zod.js';

export type ClearancePrecheckOk = z.infer<typeof ClearancePrecheckOkSchema>;
export type ClearancePrecheckRequest = z.infer<typeof ClearancePrecheckRequestSchema>;
