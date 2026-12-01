import { describe, expect, it } from 'vitest';
import { nationalIdDigits, validateNationalId } from './national-id.ts';

// Synthetic values only (the sandbox block: 1YYYYS999…).
describe('National ID number shape', () => {
  it('takes 16 digits, typed plainly or grouped as on the card', () => {
    expect(nationalIdDigits('1200089990001000')).toBe('1200089990001000');
    expect(nationalIdDigits(' 1 2000 8 9990001 0 00 ')).toBe('1200089990001000');
  });
  it('refuses any other shape before anything is sent', () => {
    for (const bad of ['12000899900010', '12000899900010001', '1200089990001O00', '1200-0899-9000-1000']) {
      expect(nationalIdDigits(bad)).toBeNull();
      expect(validateNationalId(bad)).toBe('NATIONAL_ID_SHAPE');
    }
  });
  it('leaves an empty field to the required check', () => {
    expect(validateNationalId('')).toBeUndefined();
    expect(validateNationalId(undefined)).toBeUndefined();
    expect(validateNationalId('1200089990001000')).toBeUndefined();
  });
});
