import { describe, expect, it } from 'vitest';
import { deliveryOrigin, displayPhone, isForeignNumber, linkOrigin, receptionWhatsAppUrl, resultsMessage, studyPublicLink } from './resultsDelivery';

describe('resultsDelivery', () => {
  it('prefers the public portal link from the API', () => {
    expect(studyPublicLink({ public_url: 'https://portal.belstrel.com.mx/portal?token=a', redeem_url: '/portal?token=a' })).toBe('https://portal.belstrel.com.mx/portal?token=a');
    expect(studyPublicLink({ redeem_url: '/portal?token=b' }, 'https://portal.belstrel.com.mx/')).toBe('https://portal.belstrel.com.mx/portal?token=b');
  });
  it('builds a wa.me link with the message for the clinic WhatsApp', () => {
    const url = receptionWhatsAppUrl('526383809285', 'Hola & link');
    expect(url).toBe('https://wa.me/526383809285?text=Hola%20%26%20link');
  });
  it('writes in English too for foreign numbers', () => {
    expect(isForeignNumber('16025551234')).toBe(true);
    expect(isForeignNumber('526383809285')).toBe(false);
    expect(resultsMessage('https://x/y', 'Clínica', true)).toContain('Your results');
    expect(resultsMessage('https://x/y', 'Clínica', false)).not.toContain('Your results');
    expect(resultsMessage('https://x/y', 'Clínica', true, 'Sofía')).toContain('Los resultados de *Sofía*');
    expect(resultsMessage('https://x/y', 'Clínica', true, 'Sofía')).toContain("Sofía's results");
  });
  it('labels automatic sends and formats Mexican phones', () => {
    expect(deliveryOrigin('report-signed')).toBe('Automático al firmar');
    expect(deliveryOrigin('recepcion1')).toBe('Enviado por recepcion1');
    expect(displayPhone('6383809285')).toBe('+52 638 380 9285');
    expect(displayPhone('+1 6025551234')).toBe('+1 6025551234');
  });
});

import { whatsappDigits } from './resultsDelivery';
describe('whatsappDigits', () => {
  it.each([
    ['6383809285', '526383809285'], ['+1 6025551234', '16025551234'], ['5216383809285', '526383809285'],
    ['526383809285', '526383809285'], ['12345', ''], ['', ''], [null, ''],
  ])('%s → %s', (stored, expected) => { expect(whatsappDigits(stored)).toBe(expected); });
});

describe('linkOrigin', () => {
  it('shows the whole number so reception knows which link to close', () => {
    const link = { purpose: null, destinations: ['526383809285'], to_physician: false };
    expect(linkOrigin(link)).toBe('Enviado a +52 638 380 9285');
    expect(linkOrigin({ ...link, destinations: ['16025551234'], to_physician: true })).toBe('Enviado a un médico: +16025551234');
    expect(linkOrigin({ ...link, destinations: ['•••• 1122'] })).toBe('Enviado a •••• 1122');
    expect(linkOrigin({ ...link, destinations: [], purpose: 'qr' })).toBe('QR del estudio, sin número');
  });
});
