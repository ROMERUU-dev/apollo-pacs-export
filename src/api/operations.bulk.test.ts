import { afterEach, describe, expect, it, vi } from 'vitest';
import { operationsApi } from './operations';

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });

describe('bulk reads', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('asks for patients 200 at a time', async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => json(JSON.parse(String(init?.body)).ids.map((id: string) => ({ id }))));
    vi.stubGlobal('fetch', fetchMock);
    const ids = Array.from({ length: 450 }, (_, index) => `p${index}`);
    expect((await operationsApi.patientsByIds(ids)).map((item) => item.id)).toEqual(ids);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/patients\/lookup$/);
  });

  it('groups catalog components by study', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json([{ id: 'k1', catalog_item_id: 'c1' }, { id: 'k2', catalog_item_id: 'c1' }, { id: 'k3', catalog_item_id: 'c2' }])));
    const grouped = await operationsApi.catalogComponents();
    expect(Object.fromEntries(Object.entries(grouped).map(([id, items]) => [id, items.map((item) => item.id)]))).toEqual({ c1: ['k1', 'k2'], c2: ['k3'] });
  });
});
