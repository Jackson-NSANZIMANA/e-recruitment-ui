// The apply wizard's registry checks BEFORE submission (ADR-055): what each answer means for the
// citizen (PURE). The check after submission is the record; this decides only what the wizard shows
// and whether the citizen may go on. A clear "no" blocks. An outage never does: the checks after
// submission run anyway, so an outage must not stop an application.
import type { ClearancePrecheckOutcome, EducationPrecheckOutcome, NormalisedError } from "@usrp/api-client";

export type Tone = "success" | "information" | "warning" | "error";

export interface CheckView {
  /** i18n key of the sentence the citizen reads. */
  readonly copyKey: string;
  readonly tone: Tone;
  /** May the citizen go on to the next step? */
  readonly canContinue: boolean;
}

const EDUCATION: Readonly<Record<EducationPrecheckOutcome, CheckView>> = {
  PASSED: { copyKey: "apply.precheck.nesa.PASSED", tone: "success", canContinue: true },
  REVIEW_REQUIRED: { copyKey: "apply.precheck.nesa.REVIEW_REQUIRED", tone: "warning", canContinue: true },
  RESULTS_NOT_PUBLISHED: { copyKey: "apply.precheck.nesa.RESULTS_NOT_PUBLISHED", tone: "information", canContinue: true },
  NOT_MATCHED: { copyKey: "apply.precheck.nesa.NOT_MATCHED", tone: "error", canContinue: false },
  REQUIREMENT_NOT_MET: { copyKey: "apply.precheck.nesa.REQUIREMENT_NOT_MET", tone: "error", canContinue: false },
};

const CLEARANCE: Readonly<Record<Exclude<ClearancePrecheckOutcome, "REQUIRED" | "NOT_REQUIRED">, CheckView>> = {
  VERIFIED: { copyKey: "apply.precheck.cert.VERIFIED", tone: "success", canContinue: true },
  VERIFIED_CONTENT_REVIEW: { copyKey: "apply.precheck.cert.VERIFIED_CONTENT_REVIEW", tone: "success", canContinue: true },
  REVIEW_REQUIRED: { copyKey: "apply.precheck.cert.REVIEW_REQUIRED", tone: "warning", canContinue: true },
  MALFORMED: { copyKey: "apply.precheck.cert.MALFORMED", tone: "error", canContinue: false },
  NOT_MATCHED: { copyKey: "apply.precheck.cert.NOT_MATCHED", tone: "error", canContinue: false },
  NOT_VALID: { copyKey: "apply.precheck.cert.NOT_VALID", tone: "error", canContinue: false },
  WRONG_TYPE: { copyKey: "apply.precheck.cert.WRONG_TYPE", tone: "error", canContinue: false },
  EXPIRED: { copyKey: "apply.precheck.cert.EXPIRED", tone: "error", canContinue: false },
};

export function educationView(outcome: EducationPrecheckOutcome): CheckView {
  return EDUCATION[outcome];
}

/** REQUIRED and NOT_REQUIRED answer the requirement question, not a number: they never reach here. */
export function clearanceView(outcome: ClearancePrecheckOutcome): CheckView | null {
  return outcome === "REQUIRED" || outcome === "NOT_REQUIRED" ? null : CLEARANCE[outcome];
}

/** The edge's word for a browser that holds a staff session (EDGE_WRONG_SESSION_KIND). */
export function isStaffSession(error: NormalisedError | null): boolean {
  return error !== null && error.kind === "forbidden" && error.code === "WRONG_SESSION_KIND";
}

/**
 * A check that could not give an answer. Only an outage (a registry, or the check itself) lets the citizen
 * go on; a closed campaign, an ended session, a staff session or no network do not, because Submit would
 * fail the same way.
 */
export function failureView(error: NormalisedError, registry: "NESA" | "IREMBO"): CheckView {
  if (isStaffSession(error)) return { copyKey: "apply.precheck.staff_session", tone: "error", canContinue: false };
  switch (error.kind) {
    case "g2gUnavailable":
      return error.authority === `${registry}_UNAVAILABLE`
        ? { copyKey: registry === "NESA" ? "apply.precheck.unavailable_nesa" : "apply.precheck.unavailable_irembo", tone: "warning", canContinue: true }
        : { copyKey: "apply.precheck.unavailable", tone: "warning", canContinue: true };
    case "serverError":
      return error.status === 429
        ? { copyKey: "apply.precheck.rate_limited", tone: "warning", canContinue: false }
        : { copyKey: "apply.precheck.unavailable", tone: "warning", canContinue: true };
    case "conflict":
      return error.outcome === "CAMPAIGN_NOT_OPEN"
        ? { copyKey: "apply.precheck.campaign_closed", tone: "error", canContinue: false }
        : { copyKey: "apply.precheck.unavailable", tone: "warning", canContinue: true };
    case "unauthenticated":
      return { copyKey: "apply.session_body", tone: "error", canContinue: false };
    case "network":
      return { copyKey: "apply.offline_body", tone: "warning", canContinue: false };
    case "malformed":
      return { copyKey: "apply.precheck.unavailable", tone: "warning", canContinue: true };
    case "forbidden":
    case "notFound":
    case "badRequest":
    case "unprocessable":
    case "unsupportedAgency":
      return { copyKey: "apply.precheck.unavailable", tone: "warning", canContinue: true };
  }
}

/**
 * What the review step and the certificate attach need to know about the certificate:
 *   NOT_REQUIRED  the campaign asks none (nothing to attach);
 *   CHECKED       Irembo answered and the citizen may go on (the number is attached after submission);
 *   UNCHECKED     the check could not run; the citizen went on, and gives the number later if needed.
 */
export type CertificateStanding =
  | { readonly kind: "NOT_REQUIRED" }
  | { readonly kind: "CHECKED"; readonly outcome: ClearancePrecheckOutcome; readonly number: string }
  | { readonly kind: "UNCHECKED"; readonly number: string | null };

/** Spaces and hyphens forgiven, upper-cased: the shape every hop normalises to. */
export function normaliseCertificateNumber(raw: string): string {
  return raw.trim().replace(/[\s-]/g, "").toUpperCase();
}
