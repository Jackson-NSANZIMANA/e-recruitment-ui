import { describe, expect, it } from "vitest";
import type { NormalisedError } from "@usrp/api-client";
import { clearanceView, educationView, failureView, isStaffSession, normaliseCertificateNumber } from "./prechecks.js";

describe("registry checks before submission (ADR-055)", () => {
  it("a clear no blocks; a pass or a review lets the citizen go on", () => {
    expect(educationView("PASSED").canContinue).toBe(true);
    expect(educationView("REVIEW_REQUIRED").canContinue).toBe(true);
    expect(educationView("RESULTS_NOT_PUBLISHED").canContinue).toBe(true);
    expect(educationView("NOT_MATCHED").canContinue).toBe(false);
    expect(educationView("REQUIREMENT_NOT_MET").canContinue).toBe(false);
    for (const ok of ["VERIFIED", "VERIFIED_CONTENT_REVIEW", "REVIEW_REQUIRED"] as const) expect(clearanceView(ok)?.canContinue).toBe(true);
    for (const no of ["MALFORMED", "NOT_MATCHED", "NOT_VALID", "WRONG_TYPE", "EXPIRED"] as const) expect(clearanceView(no)?.canContinue).toBe(false);
  });

  it("the requirement answers are not verdicts on a number", () => {
    expect(clearanceView("REQUIRED")).toBeNull();
    expect(clearanceView("NOT_REQUIRED")).toBeNull();
  });

  it("an outage never blocks, and names the registry that could not be asked", () => {
    const nesa: NormalisedError = { kind: "g2gUnavailable", status: 503, authority: "NESA_UNAVAILABLE" };
    const irembo: NormalisedError = { kind: "g2gUnavailable", status: 503, authority: "IREMBO_UNAVAILABLE" };
    const hop: NormalisedError = { kind: "g2gUnavailable", status: 503, authority: "UPSTREAM_UNAVAILABLE" };
    expect(failureView(nesa, "NESA")).toMatchObject({ copyKey: "apply.precheck.unavailable_nesa", canContinue: true });
    expect(failureView(irembo, "IREMBO")).toMatchObject({ copyKey: "apply.precheck.unavailable_irembo", canContinue: true });
    expect(failureView(hop, "NESA")).toMatchObject({ copyKey: "apply.precheck.unavailable", canContinue: true });
    expect(failureView({ kind: "serverError", status: 502, code: "UPSTREAM_CONTRACT_MISMATCH" }, "NESA").canContinue).toBe(true);
  });

  it("what Submit would refuse the same way blocks here too", () => {
    expect(failureView({ kind: "conflict", status: 409, outcome: "CAMPAIGN_NOT_OPEN", data: {} }, "NESA")).toMatchObject({ copyKey: "apply.precheck.campaign_closed", canContinue: false });
    expect(failureView({ kind: "unauthenticated", status: 401, code: "revoked" }, "IREMBO").canContinue).toBe(false);
    expect(failureView({ kind: "network" }, "IREMBO").canContinue).toBe(false);
    expect(failureView({ kind: "serverError", status: 429, code: "RATE_LIMITED" }, "NESA").canContinue).toBe(false);
  });

  it("a staff session in this browser is named as such, not as a NIDA or registry problem", () => {
    const staff: NormalisedError = { kind: "forbidden", status: 403, code: "WRONG_SESSION_KIND" };
    expect(isStaffSession(staff)).toBe(true);
    expect(isStaffSession({ kind: "forbidden", status: 403, code: "FORBIDDEN" })).toBe(false);
    expect(failureView(staff, "NESA")).toMatchObject({ copyKey: "apply.precheck.staff_session", canContinue: false });
  });

  it("normalises the number as every hop does (synthetic values)", () => {
    expect(normaliseCertificateNumber(" s990000000001-9a8b ")).toBe("S9900000000019A8B");
  });
});
