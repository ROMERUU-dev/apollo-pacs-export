import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, isFreshAuthenticationError } from './client';
import { apolloReauthenticateURL } from '../auth';

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

describe('fresh authentication for Cash', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('recognises the backend fresh_auth_required answer', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(401, { detail: { code: 'fresh_auth_required', message: 'Sign in again to access Cash.' } })));
    const error = await apiRequest('/cash/access', { method: 'POST' }).catch((value: unknown) => value);
    expect(isFreshAuthenticationError(error)).toBe(true);
    expect((error as Error).message).toContain('contraseña');
  });

  it('keeps a plain 401 as an expired session', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(401, { detail: 'Bearer token required.' })));
    const error = await apiRequest('/session').catch((value: unknown) => value);
    expect(isFreshAuthenticationError(error)).toBe(false);
    expect((error as Error).message).toBe('Belstrel PACS session requires authentication.');
  });

  it('signs out and goes straight back to the sign-in form', () => {
    expect(apolloReauthenticateURL('/recepcion')).toBe('/oauth2/sign_out?rd=%2Foauth2%2Fstart%3Frd%3D%252Frecepcion');
  });
});
