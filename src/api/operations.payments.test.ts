import { afterEach, describe, expect, it, vi } from 'vitest';
import { operationsApi } from './operations';

describe('cash payments', () => {
  afterEach(() => vi.restoreAllMocks());

  it('sends the Idempotency-Key header the API requires', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ id: 'pay1' }), { status: 201, headers: { 'Content-Type': 'application/json' } }));
    await operationsApi.pay('cs1', 'q1', '350.00', 'MXN', 'cash');
    const [, init] = fetchMock.mock.calls[0];
    const headers = new Headers((init as RequestInit).headers);
    expect(headers.get('Idempotency-Key')).toMatch(/.+/);
  });
});
