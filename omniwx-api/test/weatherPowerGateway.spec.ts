import { env, runInDurableObject, SELF } from 'cloudflare:test';
import { describe, expect, it, vi } from 'vitest';
import { WeatherPowerGateway } from '../src/services/weatherPowerGateway';
import { protectedWeatherPowerFetch, retryAfterSeconds } from '../src/services/weatherPowerGatewayClient';
import { weatherPowerDimensions } from '../src/services/weatherPowerMetrics';

const namespace = (env as unknown as { WEATHERPOWER_GATEWAY: DurableObjectNamespace }).WEATHERPOWER_GATEWAY;
const tile = (key = 'ATX_N0B_2026_12_30_12_00_00') => `https://weatherpower.app/wpcc-render/v1/radar/tile/${key}/7/20/44.png`;
const png = () => new Response(new Uint8Array([137,80,78,71,13,10,26,10,0]));
const request = (url = tile()) => new Request('https://gateway.internal/fetch', {method:'POST',body:JSON.stringify({url})});
async function fixture(name: string, work: (gateway: WeatherPowerGateway, state: DurableObjectState) => Promise<void>) {
  // Tests run sequentially. Reuse one actor with explicitly empty storage rather
  // than retaining a new SQLite actor/file-handle set for every scenario. On
  // Windows ARM64 WSL, opening later actors can block inside native openat before
  // this callback starts. Reconstruction within a scenario still shares storage.
  const stub = namespace.get(namespace.idFromName('isolated-gateway-fixture'));
  await runInDurableObject(stub, async (_instance, state) => {
    await state.storage.deleteAll();
    const gateway = new WeatherPowerGateway(state, { WEATHERPOWER_API_KEY:'test-only' });
    // No test in this suite sends a network request to the real provider.
    gateway.fetchProvider = vi.fn(async () => { throw new Error('unexpected upstream'); }) as typeof fetch;
    try { await work(gateway, state); }
    finally { await state.storage.deleteAll(); }
  });
}

describe('shared WeatherPower delivery', () => {
  it('does not rewrite tile recency during repeat playback and retains exact expiry', async () => {
    await fixture('recency', async (gateway,state) => {
      gateway.fetchProvider=vi.fn(async()=>png()) as typeof fetch;
      await gateway.fetch(request());
      const original=state.storage.sql.exec<{touched:number;expires:number}>('SELECT touched,expires FROM responses').one();
      await new Promise(r=>setTimeout(r,5));
      for(let i=0;i<10;i++) await gateway.fetch(request());
      expect(state.storage.sql.exec('SELECT touched,expires FROM responses').one()).toEqual(original);
      state.storage.sql.exec('UPDATE responses SET touched=?',Date.now()-61_000);
      await gateway.fetch(request());
      const refreshed=state.storage.sql.exec<{touched:number;expires:number}>('SELECT touched,expires FROM responses').one();
      expect(refreshed.touched).toBeGreaterThan(original.touched);
      expect(refreshed.expires).toBe(original.expires);
      expect(gateway.fetchProvider).toHaveBeenCalledTimes(1);
    });
  });
  it('fails closed when cache storage cannot be read', async () => {
    await fixture('storage-failure',async gateway=>{
      const internal=gateway as unknown as {sql:SqlStorage};
      const original=internal.sql;
      internal.sql={exec(){throw Error('sensitive bindings must not escape');}} as unknown as SqlStorage;
      const response=await gateway.fetch(request());
      expect(response.status).toBe(503);
      expect(response.headers.get('retry-after')).toBe('15');
      expect(await response.text()).not.toContain('sensitive');
      expect(gateway.fetchProvider).not.toHaveBeenCalled();
      internal.sql=original;
      const stats=await (await gateway.fetch(new Request('https://gateway.internal/stats'))).json() as any;
      expect(stats.processDiagnostics.cacheFailures).toBe(1);
    });
  });
  it('reports bounded product/age dimensions without site or tile identifiers',()=>{
    const now=Date.parse('2026-12-30T12:10:00Z');
    expect(weatherPowerDimensions(new URL(tile()),now)).toEqual({product:'local-reflectivity',kind:'tile',frameAge:'0-15m'});
    expect(weatherPowerDimensions(new URL('https://weatherpower.app/v1/mrms/history?product=echotop'),now).product).toBe('tops');
    const data=weatherPowerDimensions(new URL('https://weatherpower.app/v1/mrms/history?product=sensitive-value'),now);
    expect(data.product).toBe('other');
    expect(JSON.stringify(data)).not.toContain('sensitive');
  });
  it('negative-caches corrupt tiles without poisoning another available product',async()=>{
    await fixture('invalid-body',async gateway=>{
      gateway.fetchProvider=vi.fn(async()=>new Response('not a PNG')) as typeof fetch;
      expect((await gateway.fetch(request())).status).toBe(502);
      expect((await gateway.fetch(request())).status).toBe(502);
      expect(gateway.fetchProvider).toHaveBeenCalledTimes(1);
      gateway.fetchProvider=vi.fn(async()=>png()) as typeof fetch;
      expect((await gateway.fetch(request(tile('other-product')))).status).toBe(200);
    });
  });
  it('serves retained immutable tiles during a simulated provider outage',async()=>{
    await fixture('outage',async gateway=>{
      gateway.fetchProvider=vi.fn(async()=>png()) as typeof fetch;
      await gateway.fetch(request());
      gateway.fetchProvider=vi.fn(async()=>new Response(null,{status:503})) as typeof fetch;
      expect((await gateway.fetch(request(tile('outage')))).status).toBe(502);
      expect((await gateway.fetch(request(tile('another')))).status).toBe(429);
      expect((await gateway.fetch(request())).status).toBe(200);
      expect(gateway.fetchProvider).toHaveBeenCalledTimes(1);
    });
  });
  it('aborts a slow upstream at the total deadline',async()=>{
    await fixture('slow',async gateway=>{
      gateway.fetchProvider=vi.fn(async(_input,init)=>new Promise<Response>((_resolve,reject)=>{
        init?.signal?.addEventListener('abort',()=>reject(new DOMException('timeout','AbortError')),{once:true});
      })) as typeof fetch;
      const started=Date.now();
      const response=await gateway.fetch(request());
      expect(response.status).toBe(503);
      expect(Date.now()-started).toBeGreaterThanOrEqual(9500);
      expect(Date.now()-started).toBeLessThan(13000);
    });
  },15000);
  it('does not pass the Durable Object as the global fetch receiver', async () => {
    const stub=namespace.get(namespace.idFromName('fetch-receiver'));
    await runInDurableObject(stub,async(_instance,state)=>{
      let receiver: unknown;
      const spy=vi.spyOn(globalThis,'fetch').mockImplementation(function(this: unknown) {
        receiver=this;
        return Promise.resolve(png());
      });
      try {
        const gateway=new WeatherPowerGateway(state,{WEATHERPOWER_API_KEY:'test-only'});
        expect((await gateway.fetch(request())).status).toBe(200);
        expect(spy).toHaveBeenCalledTimes(1);
        expect(receiver).not.toBe(gateway);
      } finally { spy.mockRestore(); }
    });
  });
  it('uses the runtime fetch without a gateway receiver', async () => {
    const stub=namespace.get(namespace.idFromName('runtime-fetch'));
    await runInDurableObject(stub,async(_instance,state)=>{
      const gateway=new WeatherPowerGateway(state,{WEATHERPOWER_API_KEY:'test-only'});
      // Exercise native fetch binding without contacting any external host.
      const response=await gateway.fetchProvider('data:text/plain,runtime-fetch-ok');
      expect(await response.text()).toBe('runtime-fetch-ok');
    });
  });
  it('serves 1,000 overlapping clients from one upstream tile and survives reconstruction', async () => {
    await fixture('thousand-shared', async (gateway, state) => {
      const upstream = vi.fn(async () => { await new Promise(r=>setTimeout(r,20)); return png(); });
      gateway.fetchProvider = upstream as typeof fetch;
      const responses = await Promise.all(Array.from({length:1000}, () => gateway.fetch(request())));
      expect(responses.every(response => response.status === 200)).toBe(true);
      await Promise.all(responses.map(response=>response.arrayBuffer()));
      expect(upstream).toHaveBeenCalledTimes(1);
      const restarted = new WeatherPowerGateway(state, {WEATHERPOWER_API_KEY:'test-only'});
      restarted.fetchProvider = vi.fn(async()=>{throw new Error('cache must survive restart');}) as typeof fetch;
      const hit = await restarted.fetch(request());
      expect(hit.headers.get('x-omni-provider-cache')).toBe('shared-hit');
      expect((await hit.arrayBuffer()).byteLength).toBe(9);
      expect(restarted.fetchProvider).not.toHaveBeenCalled();
      const stats=await (await restarted.fetch(new Request('https://gateway.internal/stats'))).json() as any;
      expect(stats.counters['upstream-attempt']).toBe(1);
      expect(stats.cache.entries).toBe(1);
      expect(state.storage.sql.exec<{value:number}>("SELECT value FROM control WHERE key='cache-rows'").one().value).toBe(1);
      expect(state.storage.sql.exec<{value:number}>("SELECT value FROM control WHERE key='cache-bytes'").one().value).toBe(9);
      expect(JSON.stringify(stats)).not.toContain('test-only');
    });
  });
  it('preserves provider cooldown across products and reconstruction while serving cached data', async () => {
    await fixture('cooldown', async (gateway,state) => {
      const upstream=vi.fn().mockImplementationOnce(async()=>png()).mockImplementationOnce(async()=>new Response(null,{status:429,headers:{'Retry-After':'300'}}));
      gateway.fetchProvider=upstream;
      expect((await gateway.fetch(request())).status).toBe(200);
      const limited=await gateway.fetch(request(tile('other')));
      expect(limited.status).toBe(429);expect(limited.headers.get('retry-after')).toBe('300');
      const restarted=new WeatherPowerGateway(state,{WEATHERPOWER_API_KEY:'test-only'});
      restarted.fetchProvider=upstream;
      expect((await restarted.fetch(request(tile('third')))).status).toBe(429);
      expect((await restarted.fetch(request())).status).toBe(200);
      expect(upstream).toHaveBeenCalledTimes(2);
    });
  });
  it('bounds simultaneous cold work without imposing a daily service cutoff', async () => {
    await fixture('concurrency', async (gateway,state) => {
      state.storage.sql.exec('INSERT OR REPLACE INTO control VALUES (?,?)','day',Math.floor(Date.now()/86400000));
      state.storage.sql.exec('INSERT OR REPLACE INTO control VALUES (?,?)','day-count',1000000);
      let active=0,peak=0;
      gateway.fetchProvider=vi.fn(async()=>{active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,40));active--;return png();}) as typeof fetch;
      const responses=await Promise.all(Array.from({length:12},(_,i)=>gateway.fetch(request(tile(`cold-${i}`)))));
      expect(responses.every(response=>response.status===200)).toBe(true);
      expect(peak).toBeLessThanOrEqual(8);expect(peak).toBeGreaterThan(1);
    });
  });
  it('counts redirect hops and never sends credentials to other hosts', async () => {
    await fixture('redirects',async(gateway,state)=>{
      gateway.fetchProvider=vi.fn(async()=>new Response(null,{status:307,headers:{location:'https://untrusted.invalid/tile'}})) as typeof fetch;
      expect((await gateway.fetch(request())).status).toBe(502);
      expect(gateway.fetchProvider).toHaveBeenCalledTimes(1);
      expect(state.storage.sql.exec<{value:number}>("SELECT value FROM control WHERE key='metric:upstream-attempt'").one().value).toBe(1);
    });
  });
  it('paces distinct cold tiles and combines repeated failures without more provider calls',async()=>{
    await fixture('pacing',async(gateway)=>{
      const attempts:number[]=[];
      gateway.fetchProvider=vi.fn(async()=>{attempts.push(Date.now());return png();}) as typeof fetch;
      const responses=await Promise.all(Array.from({length:20},(_,i)=>gateway.fetch(request(tile(`paced-${i}`)))));
      expect(responses.every(response=>response.status===200)).toBe(true);
      for(const time of attempts) expect(attempts.filter(at=>at>=time && at<time+1000).length).toBeLessThanOrEqual(16);
      const missing=vi.fn(async()=>new Response(null,{status:404}));gateway.fetchProvider=missing as typeof fetch;
      expect((await gateway.fetch(request(tile('missing')))).status).toBe(502);
      expect((await gateway.fetch(request(tile('missing')))).status).toBe(502);
      expect(missing).toHaveBeenCalledTimes(1);
    });
  });
  it('rejects invalid targets and missing bindings without unprotected fallback',async()=>{
    expect((await SELF.fetch('https://omniwx.test/internal/weatherpower/gateway-stats')).status).toBe(401);
    await fixture('invalid',async(gateway)=>{
      expect((await gateway.fetch(request('https://example.com/'))).status).toBe(400);
      expect(gateway.fetchProvider).not.toHaveBeenCalled();
    });
    expect((await protectedWeatherPowerFetch({})('https://weatherpower.app/')).status).toBe(503);
  });
  it('honors long numeric and HTTP-date retry advice',()=>{
    const now=Date.parse('2026-12-30T12:00:00Z');
    expect(retryAfterSeconds('300',now,60)).toBe(300);
    expect(retryAfterSeconds('Wed, 30 Dec 2026 12:10:00 GMT',now,60)).toBe(600);
    expect(retryAfterSeconds('invalid',now,60)).toBe(60);
  });
  it('maintains cache totals through expiry and re-fetch without scanning retained entries',async()=>{
    await fixture('cache-accounting',async(gateway,state)=>{
      gateway.fetchProvider=vi.fn(async()=>png()) as typeof fetch;
      await gateway.fetch(request());await gateway.fetch(request(tile('retained')));
      state.storage.sql.exec('UPDATE responses SET expires=0 WHERE key=?',tile());
      await gateway.fetch(request());
      const stats=await (await gateway.fetch(new Request('https://gateway.internal/stats'))).json() as any;
      expect(stats.cache).toEqual({bytes:18,entries:2});
      expect(state.storage.sql.exec<{value:number}>("SELECT value FROM control WHERE key='cache-rows'").one().value).toBe(2);
      expect(state.storage.sql.exec<{value:number}>("SELECT value FROM control WHERE key='cache-bytes'").one().value).toBe(18);
    });
  });
  it('initializes totals for an existing cache and evicts the oldest entry at capacity',async()=>{
    await fixture('cache-capacity',async(_gateway,state)=>{
      state.storage.sql.exec("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<20000) INSERT INTO responses SELECT 'seed-'||i,X'89504E470D0A1A0A00','image/png',?,9,i FROM n",Date.now()+60000);
      state.storage.sql.exec("DELETE FROM control WHERE key IN ('cache-rows','cache-bytes')");
      const restarted=new WeatherPowerGateway(state,{WEATHERPOWER_API_KEY:'test-only'});
      restarted.fetchProvider=vi.fn(async()=>png()) as typeof fetch;
      expect((await restarted.fetch(request())).status).toBe(200);
      expect(state.storage.sql.exec<{n:number}>('SELECT COUNT(*) AS n FROM responses').one().n).toBe(20000);
      expect(state.storage.sql.exec("SELECT key FROM responses WHERE key='seed-1'").toArray()).toHaveLength(0);
      expect(state.storage.sql.exec<{value:number}>("SELECT value FROM control WHERE key='cache-rows'").one().value).toBe(20000);
      expect(state.storage.sql.exec<{value:number}>("SELECT value FROM control WHERE key='cache-bytes'").one().value).toBe(180000);
    });
  });
  it('reuses a mixed 32-tile working set for 1,000 simulated viewers',async()=>{
    await fixture('mixed-viewers',async(gateway)=>{
      const body=new Uint8Array(50_000);body.set([137,80,78,71,13,10,26,10]);
      const upstream=vi.fn(async()=>new Response(body));gateway.fetchProvider=upstream as typeof fetch;
      const keys=Array.from({length:32},(_,i)=>tile(`mixed-${i}`));
      const cold=await Promise.all(keys.map(key=>gateway.fetch(request(key))));
      expect(cold.every(response=>response.ok)).toBe(true);
      await Promise.all(cold.map(response=>response.arrayBuffer()));
      // Ten batches of 100 viewers, each viewing eight overlapping tiles.
      // Bound test-client buffering; this is a reuse test, not a latency SLA.
      for(let batch=0;batch<10;batch++){
        const lengths=await Promise.all(Array.from({length:800},async(_,i)=>{
          const response=await gateway.fetch(request(keys[(i+batch)%keys.length]));
          expect(response.status).toBe(200);
          return (await response.arrayBuffer()).byteLength;
        }));
        expect(lengths.every(length=>length===body.byteLength)).toBe(true);
      }
      expect(upstream).toHaveBeenCalledTimes(32);
    });
  },20000);
});
