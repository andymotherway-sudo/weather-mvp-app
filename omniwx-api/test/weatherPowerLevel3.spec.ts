import {describe,it,expect,vi} from 'vitest';
import {handleWeatherPowerLevel3} from '../src/services/weatherPowerLevel3';
const env={WEATHERPOWER_API_KEY:'test-only',WEATHERPOWER_DUALPOL_ENABLED:'1'};
function fixture(site='ATX',product='N0B',age=5) {
 const time=new Date(Math.floor((Date.now()-age*60000)/1000)*1000);
 const key=`${site}_${product}_${time.toISOString().slice(0,19).replace(/[-T:]/g,'_')}`;
 return {site,product,units:product==='N0G'?'kt':product==='N0C'?'':product==='N0X'?'dB':'dBZ',frames:[{key,valid:time.toISOString()}]};
}
function setup() {
 const entries=new Map<string,Response>();const waits:Promise<unknown>[]=[];
 const cache={match:vi.fn(async (key:Request)=>entries.get(key.url)?.clone()),put:vi.fn(async (key:Request,value:Response)=>{entries.set(key.url,value.clone());})};
 const ctx={waitUntil:(promise:Promise<unknown>)=>{waits.push(promise);}};
 const call=(query='site=KATX&product=N0B&minutes=60',fetchImpl:typeof fetch=vi.fn(),path='timeline',method='GET')=>handleWeatherPowerLevel3(new Request(`https://omniwx.test/v1/radar/weatherpower/level3/${path}?${query}`,{method}),env,ctx,cache as any,fetchImpl);
 return {call,cache,ctx,waits};
}
describe('WeatherPower Level III delivery',()=>{
 it.each(['N0C','N0X'])('rejects cross-product tiles and wrong units for %s',async product=>{
  const {call}=setup();const fetcher=vi.fn();const frame=fixture('ATX',product).frames[0].key;
  const wrongProduct=product==='N0C'?'N0X':'N0C';
  expect((await call(`site=ATX&product=${wrongProduct}&frame=${frame}`,fetcher,'tiles/7/20/44.png')).status).toBe(400);
  expect(fetcher).not.toHaveBeenCalled();
  const body=fixture('ATX',product);body.units=product==='N0C'?'%':'dBZ';
  expect((await call(`site=ATX&product=${product}`,(async()=>new Response(JSON.stringify(body))) as typeof fetch)).status).toBe(502);
 });
 it.each(['N0C','N0X'])('serves and caches immutable %s PNG tiles',async product=>{
  const {call,waits}=setup();const frame=fixture('ATX',product).frames[0].key;
  const png=new Uint8Array([137,80,78,71,13,10,26,10,0]);
  const fetcher=vi.fn(async()=>new Response(png,{headers:{'content-type':'image/png'}}));
  const query=`site=ATX&product=${product}&frame=${frame}`;
  const first=await call(query,fetcher as typeof fetch,'tiles/7/20/44.png');expect(first.status).toBe(200);
  expect(first.headers.get('x-omni-attribution')).toBe('Data: WeatherPower');
  await Promise.all(waits);const cached=await call(query,fetcher as typeof fetch,'tiles/7/20/44.png');
  expect(cached.headers.get('x-omni-cache-hit')).toBe('1');expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it('only forwards credentials across provider-owned matching-path redirects',async()=>{
  const {call}=setup();const fetcher=vi.fn().mockResolvedValueOnce(new Response(null,{status:302,headers:{location:'https://render.weatherpower.app/v1/radar/history?site=ATX&product=N0B&minutes=60'}})).mockResolvedValueOnce(new Response(JSON.stringify(fixture())));
  expect((await call(undefined,fetcher)).status).toBe(200);expect(fetcher).toHaveBeenCalledTimes(2);
  const blocked=vi.fn(async()=>new Response(null,{status:302,headers:{location:'https://untrusted.invalid/v1/radar/history'}}));
  expect((await setup().call(undefined,blocked as typeof fetch)).status).toBe(502);expect(blocked).toHaveBeenCalledTimes(1);
 });
 it('bounds native histories at sixty scans and preserves latest times',async()=>{
  const {call}=setup();const body=fixture();body.frames=Array.from({length:100},(_,i)=>fixture('ATX','N0B',i+1).frames[0]);
  const res=await call('site=ATX&product=N0B&minutes=180',(async()=>new Response(JSON.stringify(body))) as typeof fetch);const data=await res.json() as any;
  expect(data.frames).toHaveLength(60);expect(data.frames.at(-1).validTime).toBe(body.frames[0].valid);
 });
 it('keeps the timeout active while an upstream body is stalled',async()=>{
  vi.useFakeTimers();
  try {
   const {call}=setup();const fetcher=vi.fn(async(_url:any,options:any)=>({ok:true,json:()=>new Promise((_resolve,reject)=>options.signal.addEventListener('abort',()=>reject(new Error('aborted'))))}));
   const pending=call(undefined,fetcher as typeof fetch);await vi.advanceTimersByTimeAsync(12001);
   const response=await pending;expect(response.status).toBe(502);expect(await response.json()).toMatchObject({error:'weatherpower-timeout'});
  } finally {vi.useRealTimers();}
 });

 it.each(['N0B','N0G','N0C','N0X'])('retains %s scan identity, native time, units and attribution',async product=>{
  const {call}=setup();const body=fixture('ATX',product);
  const fetcher=vi.fn(async()=>new Response(JSON.stringify(body)));
  const res=await call(`site=KATX&product=${product}&minutes=60`,fetcher as typeof fetch);
  expect(res.status).toBe(200);const data=await res.json() as any;
  expect(data).toMatchObject({site:'ATX',product,units:body.units,attribution:'Data: WeatherPower',maxZoom:16,staleAfterMinutes:30});
  expect(data.frames[0]).toMatchObject({frame:body.frames[0].key,validTime:body.frames[0].valid});
  expect(fetcher).toHaveBeenCalledWith(expect.stringContaining(`site=ATX&product=${product}`),expect.objectContaining({headers:expect.objectContaining({'X-API-Key':'test-only'})}));
  expect(JSON.stringify(data)).not.toContain('test-only');
 });
 it.each(['site=ATX&product=N0S','site=../ATX&product=N0B','site=ATX&product=N0B&minutes=300'])('rejects unsupported inputs without upstream: %s',async query=>{
  const {call}=setup();const fetcher=vi.fn();expect((await call(query,fetcher)).status).toBe(400);expect(fetcher).not.toHaveBeenCalled();
 });
 it.each(['site','product','units','frame','time','future','stale'])('rejects invalid %s provenance or freshness',async kind=>{
  const {call}=setup();const body=fixture();
  if(kind==='site')body.site='IWA';if(kind==='product')body.product='N0G';if(kind==='units')body.units='mph';
  if(kind==='frame')body.frames[0].key=body.frames[0].key.replace('ATX','IWA');
  if(kind==='time')body.frames[0].valid=new Date().toISOString();
  const value=kind==='future'?fixture('ATX','N0B',-5):kind==='stale'?fixture('ATX','N0B',35):body;
  expect((await call(undefined,(async()=>new Response(JSON.stringify(value))) as typeof fetch)).status).toBeGreaterThanOrEqual(500);
 });
 it('coalesces concurrent misses, caches only validated output and isolates sites',async()=>{
  const {call,waits}=setup();let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});
  const fetcher=vi.fn(async(url:any)=>{await gate;return new Response(JSON.stringify(fixture(new URL(url).searchParams.get('site')!)));});
  const first=call(undefined,fetcher as typeof fetch);const second=call(undefined,fetcher as typeof fetch);
  await new Promise(resolve=>setTimeout(resolve,0));expect(fetcher).toHaveBeenCalledTimes(1);release();
  await Promise.all([first,second]);await Promise.all(waits);
  expect((await call(undefined,fetcher as typeof fetch)).headers.get('x-omni-cache-hit')).toBe('1');
  await call('site=IWA&product=N0B',fetcher as typeof fetch);expect(fetcher).toHaveBeenCalledTimes(2);
 });
 it('does not serve an old cached history after outage or expose upstream errors',async()=>{
  const {call,waits}=setup();await call(undefined,(async()=>new Response(JSON.stringify(fixture()))) as typeof fetch);await Promise.all(waits);
  const clock=vi.spyOn(Date,'now').mockReturnValue(Date.now()+31*60000);
  try {const res=await call(undefined,(async()=>new Response('secret-provider-error',{status:503})) as typeof fetch);expect(res.status).toBe(502);expect(await res.text()).not.toContain('secret-provider-error');}finally{clock.mockRestore();}
 });
 it('rejects mismatched tile identities and invalid tile coordinates before upstream',async()=>{
  const {call}=setup();const fetcher=vi.fn();const frame=fixture('IWA').frames[0].key;
  expect((await call(`site=ATX&product=N0B&frame=${frame}`,fetcher,'tiles/7/20/44.png')).status).toBe(400);
  expect((await call(`site=IWA&product=N0B&frame=${frame}`,fetcher,'tiles/17/20/44.png')).status).toBe(400);
  expect((await call(`site=IWA&product=N0B&frame=${frame}`,fetcher,'tiles/1/2/0.png')).status).toBe(400);
  expect(fetcher).not.toHaveBeenCalled();
 });
 it('only caches a PNG and never caches a non-image upstream response',async()=>{
  const {call,cache}=setup();const query=`site=ATX&product=N0B&frame=${fixture().frames[0].key}`;
  const invalid=await call(query,(async()=>new Response('not-png')) as typeof fetch,'tiles/7/20/44.png');expect(invalid.status).toBe(502);expect(cache.put).not.toHaveBeenCalled();
  const valid=await call(query,(async()=>new Response(new Uint8Array([137,80,78,71,13,10,26,10]))) as typeof fetch,'tiles/7/20/44.png');expect(valid.status).toBe(200);expect(valid.headers.get('x-omni-attribution')).toBe('Data: WeatherPower');
 });
 it('requires configured secrets and accepts GET only',async()=>{
  const {call,cache,ctx}=setup();expect((await call(undefined,vi.fn(),'timeline','POST')).status).toBe(405);
  const fetcher=vi.fn();const r=await handleWeatherPowerLevel3(new Request('https://omniwx.test/v1/radar/weatherpower/level3/timeline?site=ATX&product=N0B'),{},ctx,cache as any,fetcher);expect(r.status).toBe(503);expect(fetcher).not.toHaveBeenCalled();
 });
});
