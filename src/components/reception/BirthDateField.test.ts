import { describe, expect, it } from 'vitest';
import { birthDateProblem, maskBirthDate, parseBirthDate } from './BirthDateField';

const today = new Date(2026, 11, 21);

describe('maskBirthDate', () => {
  it('adds the slashes while typing', () => {
    expect(maskBirthDate('02')).toBe('02');
    expect(maskBirthDate('020')).toBe('02/0');
    expect(maskBirthDate('0204')).toBe('02/04');
    expect(maskBirthDate('02041997')).toBe('02/04/1997');
    expect(maskBirthDate('020419971')).toBe('02/04/1997');
    expect(maskBirthDate('02/04/1997')).toBe('02/04/1997');
  });
});

describe('parseBirthDate', () => {
  it('reads day/month/year', () => {
    expect(parseBirthDate('02041997')).toBe('1997-04-02');
    expect(parseBirthDate('02/04/1997')).toBe('1997-04-02');
    expect(parseBirthDate('29022024')).toBe('2024-02-29');
  });
  it('rejects dates that do not exist', () => {
    expect(parseBirthDate('31022020')).toBeUndefined();
    expect(parseBirthDate('29022023')).toBeUndefined();
    expect(parseBirthDate('00011990')).toBeUndefined();
    expect(parseBirthDate('15131990')).toBeUndefined();
    expect(parseBirthDate('0204199')).toBeUndefined();
  });
});

describe('birthDateProblem', () => {
  it('accepts a real past date', () => {
    expect(birthDateProblem('02/04/1997', today)).toBeUndefined();
    expect(birthDateProblem('21/12/2026', today)).toBeUndefined();
  });
  it('explains what is wrong', () => {
    expect(birthDateProblem('', today)).toMatch(/Escribe la fecha/);
    expect(birthDateProblem('02/04/97', today)).toMatch(/8 números/);
    expect(birthDateProblem('31/02/2020', today)).toMatch(/no existe/);
    expect(birthDateProblem('22/12/2026', today)).toMatch(/futura/);
    expect(birthDateProblem('01/01/1890', today)).toMatch(/1900/);
  });
});
