import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { clinicTimeLabel } from './clinicTime';

describe('clinicTimeLabel', () => {
  const original = process.env.TZ;
  beforeEach(() => { process.env.TZ = 'America/Tijuana'; });
  afterEach(() => { if (original === undefined) delete process.env.TZ; else process.env.TZ = original; });

  it('muestra la hora de la clínica en una computadora con zona de Tijuana', () => {
    expect(new Date('2026-12-23T13:02:24-07:00').getHours()).toBe(12);
    const label = clinicTimeLabel('2026-12-23T13:02:24-07:00', new Date('2026-12-24T10:00:00-07:00'));
    expect(label).toMatch(/^23.dic\.? 01:02 p/);
  });

  it('decide si es de hoy con el día de la clínica', () => {
    // 00:10 en Hermosillo todavía es el día anterior en Tijuana.
    const now = new Date('2026-12-24T00:10:00-07:00');
    expect(clinicTimeLabel('2026-12-24T00:05:00-07:00', now)).toMatch(/^12:05 a/);
    expect(clinicTimeLabel('2026-12-23T23:30:00-07:00', now)).toMatch(/^23.dic/);
  });

  it('queda vacío sin fecha válida', () => {
    expect(clinicTimeLabel()).toBe('');
    expect(clinicTimeLabel('x')).toBe('');
  });
});
