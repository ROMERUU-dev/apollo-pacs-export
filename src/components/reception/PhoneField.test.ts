import { describe, expect, it } from 'vitest';
import { composePhone, phoneProblem } from './PhoneField';

describe('composePhone', () => {
  it('keeps Mexican numbers as before, without +52', () => {
    expect(composePhone('MX', ' 638 123 4567 ')).toBe('638 123 4567');
    expect(composePhone(undefined, '6381234567')).toBe('6381234567');
  });
  it('adds the country code for foreign numbers', () => {
    expect(composePhone('US', '(602) 555-1234')).toBe('+1 6025551234');
    expect(composePhone('ES', '612 34 56 78')).toBe('+34 612345678');
  });
  it('does not repeat a code that was already typed', () => {
    expect(composePhone('US', '+1 602 555 1234')).toBe('+1 6025551234');
  });
  it('accepts a full international number with "Otro país"', () => {
    expect(composePhone('OTRO', '+61 4 1234 5678')).toBe('+61412345678');
  });
  it('returns null when empty', () => {
    expect(composePhone('US', '  ')).toBeNull();
  });
});

describe('phoneProblem', () => {
  it('allows empty and Mexican numbers', () => {
    expect(phoneProblem('US', '')).toBeUndefined();
    expect(phoneProblem('MX', '123')).toBeUndefined();
  });
  it('flags short foreign numbers and "Otro" without +', () => {
    expect(phoneProblem('US', '602')).toMatch(/incompleto/);
    expect(phoneProblem('OTRO', '61412345678')).toMatch(/\+/);
    expect(phoneProblem('OTRO', '+61412345678')).toBeUndefined();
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
