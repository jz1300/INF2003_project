/**
 * Validation rules shared by forms. HTML5 attributes (required, pattern, min, max)
 * do the blocking in the browser; these helpers give the same rule to JS code.
 */

/** Singapore NRIC / FIN: prefix S T F G M, 7 digits, 1 check letter. e.g. S1234567D */
export const NRIC_PATTERN = '[STFGM][0-9]{7}[A-Z]';
export const NRIC_TITLE = 'NRIC/FIN: S, T, F, G or M, then 7 digits, then a letter (e.g. S1234567D)';

export function isValidNric(value: string): boolean {
  return new RegExp(`^${NRIC_PATTERN}$`).test(value);
}

/** Normalise what the user typed: trim + uppercase. */
export function normaliseNric(value: string): string {
  return value.trim().toUpperCase();
}
