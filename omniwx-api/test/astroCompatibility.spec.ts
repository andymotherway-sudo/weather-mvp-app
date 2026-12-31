import { SELF } from 'cloudflare:test';
import { expect, it, vi } from 'vitest';
import { protectLegacySkyGrid } from '../src/services/astroCompatibility';

it('legacy complete grids retain real zero and one-point scores', async () => {
  const response = Response.json({ scores: [0, 1, 100] });
  expect(await protectLegacySkyGrid(response, false)).toBe(response);
  expect((await response.json() as any).scores).toEqual([0, 1, 100]);
});

it('legacy missing and malformed cells cannot become perfect scores', async () => {
  for (const scores of [[0, null], [undefined], ['1'], [-1], [101], []]) {
    const response = await protectLegacySkyGrid(Response.json({ scores }), false);
    expect(response.status).toBe(503);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect((await response.json() as any).ok).toBe(false);
  }
});

it('updated clients retain nullable coverage and existing errors are unchanged', async () => {
  const response = Response.json({ integrityVersion: 1, scores: [null, 0, 1] });
  expect(await protectLegacySkyGrid(response, true)).toBe(response);
  expect((await response.json() as any).scores).toEqual([null, 0, 1]);
  const limited = new Response(null, { status: 429 });
  expect(await protectLegacySkyGrid(limited, false)).toBe(limited);
});

it('cached canonical grids negotiate per client without another provider fetch', async () => {
  const query = 'west=-113&south=33&east=-112&north=34&w=64&h=64';
  const key = new Request('https://compat.test/__cache__/astro/skyscore-grid/v5?' + query + '&_om_access=commercial%3Aphase2d2-dev');
  await caches.default.put(key, Response.json({ ok: true, integrityVersion: 1, scores: [null, 0, 1] }, {
    headers: { 'Cache-Control': 'max-age=300', 'X-Omni-Cached-At': String(Date.now()) },
  }));
  const spy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('No provider request expected'));
  try {
    const url = 'https://compat.test/api/astro/skyscore-grid?' + query;
    const legacy = await SELF.fetch(url);
    expect(legacy.status).toBe(503); await legacy.text();
    const modern = await SELF.fetch(url + '&integrity=1');
    expect(modern.status).toBe(200);
    expect((await modern.json() as any).scores).toEqual([null, 0, 1]);
    expect(spy).not.toHaveBeenCalled();
  } finally { spy.mockRestore(); await caches.default.delete(key); }
});

it('expired astronomy cache cannot survive provider failure as a usable forecast', async () => {
  const key = new Request('https://compat.test/__cache__/astro/inspect/v3?lat=33.123&lon=-112.456&hour=0&_om_access=commercial%3Av1');
  await caches.default.put(key, Response.json({ ok: true, skyScore: 99, integrityVersion: 1 }, {
    headers: { 'Cache-Control': 'max-age=7200', 'X-Omni-Cached-At': String(Date.now() - 3600_000) },
  }));
  const spy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Fixture offline'));
  try {
    const response = await SELF.fetch('https://compat.test/api/astro/inspect?lat=33.123&lon=-112.456&hour=0&_om_access=commercial%3Av1');
    expect(response.status).toBe(502);
    expect((await response.json() as any).skyScore).toBeUndefined();
  } finally { spy.mockRestore(); await caches.default.delete(key); }
});
