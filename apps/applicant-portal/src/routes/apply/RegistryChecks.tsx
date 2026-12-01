// The apply wizard's registry checks BEFORE submission (ADR-055).
//
//   • NesaIndexCheck: the examination index is checked with NESA on the education step. The results
//     must be the applicant's (bound to the NIDA identity) and meet what the campaign asks for.
//   • CertificateStep: the campaign is asked whether it requires a criminal-record certificate; if it
//     does, the IremboGov application number is checked with Irembo.
//
// Both decide nothing and record nothing: the checks after submission are the record. A clear "no"
// blocks the wizard; an outage never does (prechecks.ts). The values typed are never shown back
// beyond the field itself, and the certificate number is kept in memory only, never in the draft.
import React, { useState } from "react";
import { Inline, Stack, Text } from "@atlaskit/primitives/compiled";
import Button from "@atlaskit/button";
import TextField from "@atlaskit/textfield";
import Form, { Field } from "@atlaskit/form";
import SectionMessage from "@atlaskit/section-message";
import Spinner from "@atlaskit/spinner";
import {
  ApiError,
  useClearanceRequirement,
  usePrecheckMyClearance,
  usePrecheckMyEducation,
  type ApiClient,
  type ClearancePrecheckOutcome,
  type EducationPrecheckOutcome,
  type NormalisedError,
} from "@usrp/api-client";
import type { ApplicationCategory } from "@usrp/contracts";
import { useTranslation } from "@usrp/i18n";
import { CITIZEN_APPLY_NAMESPACES } from "../locales.js";
import {
  clearanceView,
  educationView,
  failureView,
  normaliseCertificateNumber,
  type CertificateStanding,
  type CheckView,
} from "./prechecks.js";

/** What the education step hands on: the outcome, or UNCHECKED when NESA could not be asked. */
export type EducationStanding = Exclude<EducationPrecheckOutcome, "NOT_MATCHED" | "REQUIREMENT_NOT_MET"> | "UNCHECKED";

function normalised(error: Error | null): NormalisedError | null {
  if (error === null) return null;
  return error instanceof ApiError ? error.normalised : { kind: "network" };
}

/** One answer for the value that was checked, so an edited value is never shown a stale verdict. */
type Checked<O> =
  | { readonly value: string; readonly kind: "ANSWER"; readonly outcome: O; readonly view: CheckView }
  | { readonly value: string; readonly kind: "FAILED"; readonly view: CheckView };

/** Copy keys of prechecks.ts under apply.precheck.* live in citizen_apply; the rest (session, offline) in common. */
function Verdict({ view, testId }: { readonly view: CheckView; readonly testId: string }): React.ReactElement {
  const { t } = useTranslation(CITIZEN_APPLY_NAMESPACES);
  const { t: tc } = useTranslation();
  return (
    <SectionMessage appearance={view.tone} testId={testId}>
      <Text size="large">{view.copyKey.startsWith("apply.precheck.") ? t(view.copyKey) : tc(view.copyKey)}</Text>
    </SectionMessage>
  );
}

export function NesaIndexCheck({ client, campaignCode, category, initialValue, onNext, onBack }: {
  readonly client: ApiClient;
  readonly campaignCode: string;
  readonly category: ApplicationCategory;
  readonly initialValue: string;
  readonly onNext: (patch: { readonly nesaIndexNumber: string; readonly educationCheck: EducationStanding }) => void;
  readonly onBack: () => void;
}): React.ReactElement {
  const { t } = useTranslation(CITIZEN_APPLY_NAMESPACES);
  const { t: tc } = useTranslation();
  const check = usePrecheckMyEducation(client);
  const [checked, setChecked] = useState<Checked<EducationPrecheckOutcome> | null>(null);

  const run = (value: string): void => {
    check.mutate(
      { campaignCode, category, nesaIndexNumber: value },
      {
        onSuccess: (outcome) => setChecked({ value, kind: "ANSWER", outcome, view: educationView(outcome) }),
        onError: (error) => {
          const n = normalised(error);
          if (n !== null) setChecked({ value, kind: "FAILED", view: failureView(n, "NESA") });
        },
      },
    );
  };

  return (
    <Form<{ nesaIndexNumber?: string }>
      onSubmit={(values) => {
        const value = values.nesaIndexNumber?.trim() ?? "";
        if (value.length === 0 || check.isPending) return;
        if (checked !== null && checked.value === value && checked.view.canContinue) {
          onNext({ nesaIndexNumber: value, educationCheck: checked.kind === "ANSWER" ? (checked.outcome as EducationStanding) : "UNCHECKED" });
          return;
        }
        run(value);
      }}
    >
      {({ formProps }) => {
        // Any edit clears the answer, so an answer on screen is always the answer to what is typed.
        const ready = checked !== null && checked.view.canContinue;
        return (
          <form {...formProps}>
            <Stack space="space.400">
              <Text size="large">{tc("apply.education_help", { registry: "NESA" })}</Text>
              <Text size="large" color="color.text.subtle">{t("apply.precheck.nesa_intro")}</Text>
              <Field name="nesaIndexNumber" label={tc("apply.nesa_label")} isRequired defaultValue={initialValue}>
                {({ fieldProps }) => (
                  <TextField
                    {...fieldProps}
                    required
                    maxLength={64}
                    autoComplete="off"
                    onChange={(event) => {
                      fieldProps.onChange(event);
                      // A changed number is a new question: the old answer no longer applies.
                      if (checked !== null) setChecked(null);
                    }}
                  />
                )}
              </Field>
              {check.isPending && (
                <Inline space="space.100" alignBlock="center">
                  <Spinner size="small" />
                  <Text size="large">{t("apply.precheck.nesa_checking")}</Text>
                </Inline>
              )}
              {!check.isPending && checked !== null && <Verdict view={checked.view} testId="nesa-precheck-result" />}
              <Inline space="space.200">
                <Button appearance="subtle" onClick={onBack}>{tc("actions.back")}</Button>
                <Button type="submit" appearance="primary" isDisabled={check.isPending}>
                  {ready ? tc("actions.next") : t("apply.precheck.nesa_check")}
                </Button>
              </Inline>
            </Stack>
          </form>
        );
      }}
    </Form>
  );
}

export function CertificateStep({ client, campaignCode, category, onNext, onBack }: {
  readonly client: ApiClient;
  readonly campaignCode: string;
  readonly category: ApplicationCategory;
  readonly onNext: (standing: CertificateStanding) => void;
  readonly onBack: () => void;
}): React.ReactElement {
  const { t } = useTranslation(CITIZEN_APPLY_NAMESPACES);
  const { t: tc } = useTranslation();
  const requirement = useClearanceRequirement(client, { campaignCode, category });
  const check = usePrecheckMyClearance(client);
  const [checked, setChecked] = useState<Checked<ClearancePrecheckOutcome> | null>(null);

  if (requirement.isPending) {
    return (
      <Inline space="space.100" alignBlock="center">
        <Spinner size="small" />
        <Text size="large">{t("apply.precheck.cert_requirement_loading")}</Text>
      </Inline>
    );
  }

  const requirementError = normalised(requirement.error);
  // The certificate flow is off here (NOT_APPLICABLE), or the campaign asks none: nothing to give.
  const notRequired =
    requirement.data === "NOT_REQUIRED" ||
    (requirementError !== null && requirementError.kind === "conflict" && requirementError.outcome === "NOT_APPLICABLE");
  if (notRequired) {
    return (
      <Stack space="space.400">
        <SectionMessage appearance="information" testId="certificate-not-required">
          <Text size="large">{t("apply.precheck.cert_not_required")}</Text>
        </SectionMessage>
        <Inline space="space.200">
          <Button appearance="subtle" onClick={onBack}>{tc("actions.back")}</Button>
          <Button appearance="primary" onClick={() => onNext({ kind: "NOT_REQUIRED" })}>{tc("actions.next")}</Button>
        </Inline>
      </Stack>
    );
  }
  // What Submit would refuse the same way (a closed campaign, an ended or staff session) blocks here too.
  const requirementFailure = requirementError === null ? null : failureView(requirementError, "IREMBO");
  if (requirementFailure !== null && !requirementFailure.canContinue) {
    return (
      <Stack space="space.400">
        <Verdict view={requirementFailure} testId="certificate-requirement-failed" />
        <Inline space="space.200">
          <Button appearance="subtle" onClick={onBack}>{tc("actions.back")}</Button>
        </Inline>
      </Stack>
    );
  }
  const requirementUnknown = requirementFailure !== null;

  const run = (raw: string): void => {
    const value = normaliseCertificateNumber(raw);
    check.mutate(
      { campaignCode, category, clearanceCertificateNumber: value },
      {
        onSuccess: (outcome) => {
          const view = clearanceView(outcome);
          // REQUIRED / NOT_REQUIRED never answer a number; treat one as a contract break, never a pass.
          setChecked(view === null ? { value: raw, kind: "FAILED", view: failureView({ kind: "malformed", detail: "requirement answer to a number" }, "IREMBO") } : { value: raw, kind: "ANSWER", outcome, view });
        },
        onError: (error) => {
          const n = normalised(error);
          if (n !== null) setChecked({ value: raw, kind: "FAILED", view: failureView(n, "IREMBO") });
        },
      },
    );
  };

  return (
    <Form<{ clearanceCertificateNumber?: string }>
      onSubmit={(values) => {
        const raw = values.clearanceCertificateNumber?.trim() ?? "";
        if (raw.length === 0 || check.isPending) return;
        if (checked !== null && checked.value === raw && checked.view.canContinue) {
          const number = normaliseCertificateNumber(raw);
          onNext(checked.kind === "ANSWER" ? { kind: "CHECKED", outcome: checked.outcome, number } : { kind: "UNCHECKED", number });
          return;
        }
        run(raw);
      }}
    >
      {({ formProps }) => {
        // Any edit clears the answer, so an answer on screen is always the answer to what is typed.
        const ready = checked !== null && checked.view.canContinue;
        return (
          <form {...formProps}>
            <Stack space="space.400">
              {requirementUnknown
                ? <SectionMessage appearance="warning"><Text size="large">{t("apply.precheck.cert_requirement_unknown")}</Text></SectionMessage>
                : <Text size="large">{t("apply.precheck.cert_intro")}</Text>}
              <Field
                name="clearanceCertificateNumber"
                label={t("citizen_docs.clearance.field_label")}
                isRequired={!requirementUnknown}
                defaultValue=""
              >
                {({ fieldProps }) => (
                  <TextField
                    {...fieldProps}
                    maxLength={64}
                    autoComplete="off"
                    aria-describedby="certificate-number-hint"
                    onChange={(event) => {
                      fieldProps.onChange(event);
                      if (checked !== null) setChecked(null);
                    }}
                  />
                )}
              </Field>
              <Text id="certificate-number-hint" size="large" color="color.text.subtle">{t("citizen_docs.clearance.hint")}</Text>
              {check.isPending && (
                <Inline space="space.100" alignBlock="center">
                  <Spinner size="small" />
                  <Text size="large">{t("apply.precheck.cert_checking")}</Text>
                </Inline>
              )}
              {!check.isPending && checked !== null && <Verdict view={checked.view} testId="certificate-precheck-result" />}
              <Inline space="space.200" shouldWrap>
                <Button appearance="subtle" onClick={onBack}>{tc("actions.back")}</Button>
                {requirementUnknown && !ready && (
                  <Button appearance="default" onClick={() => onNext({ kind: "UNCHECKED", number: null })}>{t("apply.precheck.cert_continue_without")}</Button>
                )}
                <Button type="submit" appearance="primary" isDisabled={check.isPending}>
                  {ready ? tc("actions.next") : t("apply.precheck.cert_check")}
                </Button>
              </Inline>
            </Stack>
          </form>
        );
      }}
    </Form>
  );
}
