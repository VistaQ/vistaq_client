/**
 * The part of a Malaysian number after +60. People type it as 012-345 6789, +60 12 345 6789 or 12 345 6789,
 * and all three have to end up as the same number.
 */
export function localPhone(input: string | null | undefined): string {
  let digits = (input ?? '').replace(/\D/g, '');
  // Ten digits or more, so a local number that itself starts with 60 is left alone.
  if (digits.startsWith('60') && digits.length >= 10) digits = digits.slice(2);
  return digits.replace(/^0+/, '');
}

export const fullPhone = (input: string | null | undefined): string => {
  const local = localPhone(input);
  return local && `+60${local}`;
};

/** 8 to 10 digits after +60 covers every mobile and landline number in Malaysia. */
export const isValidPhone = (input: string): boolean => /^\d{8,10}$/.test(localPhone(input));
