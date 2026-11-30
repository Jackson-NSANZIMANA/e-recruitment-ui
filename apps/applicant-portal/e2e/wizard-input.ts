import { expect, type Locator } from '@playwright/test';

/**
 * Type into a wizard field and make sure the value STAYS.
 *
 * An Atlaskit `Field` registers itself with its `Form` in an effect that runs
 * after the step renders, and registration sets the field to its initial value
 * (empty). On a loaded CI runner Playwright can type before that effect runs:
 * the text lands, then registration wipes it, and the step is submitted empty.
 * That is the flake seen in CI (the input found again and again, reading "").
 * A person cannot type within milliseconds of a step appearing; a test can.
 *
 * So the value must survive a short stability window, refilled if it did not.
 * A single `toHaveValue` right after `fill` is not enough: it can pass BEFORE
 * registration runs and then be wiped.
 */
export async function fillAndHold(field: Locator, value: string, holdMs = 300): Promise<void> {
  await expect(async () => {
    if ((await field.inputValue()) !== value) await field.fill(value);
    await field.page().waitForTimeout(holdMs);
    expect(await field.inputValue()).toBe(value);
  }).toPass({ timeout: 15_000 });
}
