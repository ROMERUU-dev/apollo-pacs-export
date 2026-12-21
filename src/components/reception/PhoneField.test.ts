import { describe, expect, it } from 'vitest';
import { composePhone, phoneProblem } from './PhoneField';

describe('composePhone', () => {
  it('saves Mexican numbers as 10 digits without +52', () => {
    expect(composePhone('MX', ' 638 123 4567 ')).toBe('6381234567');
    expect(composePhone(undefined, '638-123-4567')).toBe('6381234567');
    expect(composePhone('MX', '+52 638 123 4567')).toBe('6381234567');
  });
  it('adds the country code for foreign numbers', () => {
    expect(composePhone('US', '(602) 555-1234')).toBe('+1 6025551234');
    expect(composePhone('ES', '612 34 56 78')).toBe('+34 612345678');
  });
  it('does not repeat a code that was already typed', () => {
    expect(composePhone('US', '+1 602 555 1234')).toBe('+1 6025551234');
    expect(composePhone('US', '1 602 555 1234')).toBe('+1 6025551234');
  });
  it('drops the national 0 where the country uses one', () => {
    expect(composePhone('GB', '07700 900123')).toBe('+44 7700900123');
    expect(composePhone('GB', '+44 (0)7700 900123')).toBe('+44 7700900123');
  });
  it('accepts a full international number with "Otro país"', () => {
    expect(composePhone('OTRO', '+61 4 1234 5678')).toBe('+61412345678');
  });
  it('returns null when empty', () => {
    expect(composePhone('US', '  ')).toBeNull();
  });
});

describe('phoneProblem', () => {
  it('allows an empty phone', () => {
    expect(phoneProblem('MX', '')).toBeUndefined();
    expect(phoneProblem('US', '  ')).toBeUndefined();
  });
  it('requires exactly 10 digits in Mexico', () => {
    expect(phoneProblem('MX', '638 123 4567')).toBeUndefined();
    expect(phoneProblem('MX', '+52 638 123 4567')).toBeUndefined();
    expect(phoneProblem('MX', '638123456')).toMatch(/faltan.*/);
    expect(phoneProblem('MX', '63812345678')).toMatch(/sobran/);
    expect(phoneProblem('MX', '638123456')).toMatch(/México debe tener 10 dígitos/);
  });
  it('checks each country length', () => {
    expect(phoneProblem('US', '602 555 1234')).toBeUndefined();
    expect(phoneProblem('US', '602 555 123')).toMatch(/faltan/);
    expect(phoneProblem('GT', '5555 1234')).toBeUndefined();
    expect(phoneProblem('GT', '5555 12345')).toMatch(/sobran/);
    expect(phoneProblem('GB', '07700 900123')).toBeUndefined();
    expect(phoneProblem('BR', '11 91234 5678')).toBeUndefined();
  });
  it('rejects letters', () => {
    expect(phoneProblem('MX', '638 abc 4567')).toMatch(/solo puede llevar números/);
  });
  it('requires + with "Otro país" and 8 to 15 digits', () => {
    expect(phoneProblem('OTRO', '61412345678')).toMatch(/\+/);
    expect(phoneProblem('OTRO', '+61412345678')).toBeUndefined();
    expect(phoneProblem('OTRO', '+6141')).toMatch(/8 a 15/);
  });
});

describe('splitPhone', () => {
  it('reads stored phones back into country and number for editing', async () => {
    const { splitPhone } = await import('./PhoneField');
    expect(splitPhone('6383809285')).toEqual({ country: 'MX', number: '6383809285' });
    expect(splitPhone('+1 6025551234')).toEqual({ country: 'US', number: '6025551234' });
    expect(splitPhone('+34 612345678')).toEqual({ country: 'ES', number: '612345678' });
    expect(splitPhone('+526383809285')).toEqual({ country: 'MX', number: '6383809285' });
    expect(splitPhone(null)).toEqual({ country: 'MX', number: '' });
  });
  it('round-trips with composePhone', async () => {
    const { splitPhone } = await import('./PhoneField');
    for (const stored of ['6383809285', '+1 6025551234', '+44 7911123456']) {
      const { country, number } = splitPhone(stored);
      expect(composePhone(country, number)).toBe(stored);
    }
  });
});
