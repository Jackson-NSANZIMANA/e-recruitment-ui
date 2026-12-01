// The National ID number as the citizen types it (PURE).
//
// A Rwandan National ID number has 16 digits. The card prints it in groups
// ("1 YYYY S SSSSSSS I CC"), so spaces are forgiven. The form checks the SHAPE only, before anything is
// sent: the edge refuses anything else, and that refusal used to surface as the uniform "could not confirm
// those details", which sent citizens hunting for a wrong date of birth. A shape check says nothing about
// whether an ID exists, so it is no enumeration signal.

/** The 16 digits, spaces removed, or null when the value is not a National ID number in shape. */
export function nationalIdDigits(raw: string): string | null {
  const digits = raw.replace(/\s+/g, '');
  return /^\d{16}$/.test(digits) ? digits : null;
}

/** The field's validation: an error code for @atlaskit/form, or undefined when the shape is right. */
export function validateNationalId(raw: string | undefined): 'NATIONAL_ID_SHAPE' | undefined {
  if (raw === undefined || raw.trim() === '') return undefined; // isRequired covers an empty field
  return nationalIdDigits(raw) === null ? 'NATIONAL_ID_SHAPE' : undefined;
}
