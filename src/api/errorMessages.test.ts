import { describe, expect, it } from 'vitest';
import { apiErrorMessage, statusMessage } from './errorMessages';

describe('apiErrorMessage', () => {
  it('explains a 422 validation list in Spanish, naming the field', () => {
    expect(apiErrorMessage({ detail: [{ type: 'decimal_parsing', loc: ['body', 'opening_usd'], msg: 'Input should be a valid decimal', input: '' }] }))
      .toBe('Fondo USD: escribe un número (usa 0 si no hay).');
    expect(apiErrorMessage({ detail: [{ type: 'string_too_short', loc: ['body', 'reason'], msg: 'x', ctx: { min_length: 3 } }] }))
      .toBe('Motivo: escribe al menos 3 letras.');
    expect(apiErrorMessage({ detail: [{ type: 'string_too_short', loc: ['body', 'content'], msg: 'x', ctx: { min_length: 1 } }] }))
      .toBe('Reporte: no puede quedar vacío.');
  });

  it('uses the message of an object detail (possible duplicate patient)', () => {
    expect(apiErrorMessage({ detail: { code: 'potential_duplicate', message: 'Encontramos pacientes que podrían corresponder a la misma persona.', candidates: [] } }))
      .toBe('Encontramos pacientes que podrían corresponder a la misma persona.');
  });

  it('translates the Caja conflicts the server sends in English', () => {
    expect(apiErrorMessage({ detail: 'Card-only payments cannot generate cash change.' })).toMatch(/Con tarjeta/);
    expect(apiErrorMessage({ detail: 'Insufficient MXN cash to deliver change.' })).toMatch(/efectivo en pesos/);
    expect(apiErrorMessage({ detail: 'Report version is stale; current version is 3.' })).toMatch(/otra ventana/);
  });

  it('keeps unknown server text and falls back on the status when there is no body', () => {
    expect(apiErrorMessage({ detail: 'Algo nuevo.' })).toBe('Algo nuevo.');
    expect(apiErrorMessage(undefined)).toBeUndefined();
    expect(statusMessage(422)).toMatch(/Revisa el formulario/);
  });
});
