import { describe, it, expect } from 'vitest';
import { fullPhone, isValidPhone, localPhone } from '../../utils/phone';

describe('phone numbers', () => {
  it.each(['0123456789', '012-345 6789', '+60 12-345 6789', '60123456789', '123456789', '+600123456789'])('reads %s as the same number', typed => {
    expect(fullPhone(typed)).toBe('+60123456789');
    expect(isValidPhone(typed)).toBe(true);
  });

  it('keeps a local number that starts with 60', () => {
    expect(localPhone('0601234567')).toBe('601234567');
  });

  it.each(['', '12', '012', '0123456789012'])('refuses "%s"', typed => {
    expect(isValidPhone(typed)).toBe(false);
  });
});
