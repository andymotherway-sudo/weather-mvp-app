import {afterEach,describe,expect,it,vi} from 'vitest';
import {fetchOpenMeteo,validateOpenMeteoRequest,withOpenMeteoContext,openMeteoAwareFetch} from '../src/services/openMeteoProvider';
const url='https://api.open-meteo.com/v1/forecast?latitude=32&longitude=-125&hourly=temperature_2m,cloud_cover';
const env=()=>({OPEN_METEO_MODE:'commercial',OPEN_METEO_API_KEY:'fixture-secret-only',OPEN_METEO_PLAN:'professional'});
const ok=()=>Response.json({hourly:{time:['2026-01-01T00:00'],temperature_2m:[0],cloud_cover:[null]}});
afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();});
describe('Open-Meteo commercial boundary',()=>{
 it('fails closed when disabled or credentials are missing',async()=>{
  const f=vi.fn();for(const e of [{},{OPEN_METEO_MODE:'commercial'},{OPEN_METEO_MODE:'development-public'}])expect((await fetchOpenMeteo(url,e,{fetchImpl:f})).status).toBe(503);
  expect(f).not.toHaveBeenCalled();
 });
 it('rejects unverified hosts, redirects in parameters, keys, variables and malformed coordinates',async()=>{
  const f=vi.fn();for(const u of [url.replace('api.open-meteo.com','evil.test'),url+'&apikey=secret',url+'&redirect=https://evil.test',url.replace('cloud_cover','unknown'),url.replace('latitude=32','latitude='),url.replace('latitude=32','latitude=91'),url+'&hourly=wind_speed_10m'])expect((await fetchOpenMeteo(u,env(),{fetchImpl:f})).status).toBe(400);
  expect(f).not.toHaveBeenCalled();
 });
 it('routes commercial requests with header-only credentials and preserves zeros/nulls',async()=>{
  const f=vi.fn(async(input:any,init:any)=>{expect(new URL(input).hostname).toBe('customer-api.open-meteo.com');expect(String(input)).not.toContain('fixture-secret-only');expect(init.headers['x-api-key']).toBe('fixture-secret-only');expect(init.redirect).toBe('manual');return ok();});
  const r=await fetchOpenMeteo(url,env(),{fetchImpl:f});expect((await r.json() as any).hourly).toEqual({time:['2026-01-01T00:00'],temperature_2m:[0],cloud_cover:[null]});expect(r.headers.get('x-omni-fetched-at')).toBeTruthy();
 });
 it('blocks redirects, malformed JSON and echoed secrets without reflecting errors',async()=>{
  for(const response of [new Response(null,{status:302,headers:{location:'https://evil.test'}}),new Response('not JSON'),Response.json({value:'fixture-secret-only'}),new Response('{"value":"fixture-\\u0073ecret-only"}')]){
   const r=await fetchOpenMeteo(url,env(),{fetchImpl:vi.fn(async()=>response)});expect(r.status).toBe(502);expect(await r.text()).not.toContain('fixture-secret-only');
  }
 });
 it('does not retry 403/429 and applies cooldown with retry-after',async()=>{
  for(const status of [403,429]){const e=env(),f=vi.fn(async()=>new Response(null,{status,headers:{'retry-after':'120'}}));expect((await fetchOpenMeteo(url,e,{fetchImpl:f})).status).toBe(status);expect((await fetchOpenMeteo(url,e,{fetchImpl:f})).status).toBe(429);expect(f).toHaveBeenCalledTimes(1);}
 });
 it('times out transport and respects pre-cancellation',async()=>{
  vi.useFakeTimers();const f=vi.fn((_u:any,i:any)=>new Promise<Response>((_resolve,reject)=>i.signal.addEventListener('abort',()=>reject(new Error('private transport')))));
  const pending=fetchOpenMeteo(url,env(),{fetchImpl:f});await vi.waitFor(()=>expect(f).toHaveBeenCalledTimes(1));await vi.advanceTimersByTimeAsync(8501);expect((await pending).status).toBe(504);
  const abort=new AbortController();abort.abort();expect((await fetchOpenMeteo(url,env(),{signal:abort.signal,fetchImpl:f})).status).toBe(499);
 });
 it('canonicalizes variable ordering, caches and coalesces identical requests without credentials in keys',async()=>{
  const entries=new Map<string,Response>();const cache={match:async(r:any)=>entries.get(r.url)?.clone(),put:async(r:any,response:Response)=>{expect(r.url).not.toContain('fixture-secret-only');entries.set(r.url,response);}} as any;
  const e=env(),f=vi.fn(async()=>{await new Promise(r=>setTimeout(r,10));return ok();});
  await Promise.all(Array.from({length:10},()=>fetchOpenMeteo(url,e,{fetchImpl:f,cache})));expect(f).toHaveBeenCalledTimes(1);
  await fetchOpenMeteo(url.replace('temperature_2m,cloud_cover','cloud_cover,temperature_2m,cloud_cover'),e,{fetchImpl:f,cache});expect(f).toHaveBeenCalledTimes(1);
 });
 it('keeps concurrent request credentials scoped and leaves other providers unchanged',async()=>{
  const f=vi.spyOn(globalThis,'fetch').mockImplementation(async(_u,i)=>Response.json({identity:new Headers(i?.headers).get('x-api-key')==='first-key'?'first':'second'}));
  const responses=await Promise.all(['first-key','second-key'].map(key=>withOpenMeteoContext({env:{...env(),OPEN_METEO_API_KEY:key}},()=>openMeteoAwareFetch(url))));
  expect(await responses[0].json()).toEqual({identity:'first'});expect(await responses[1].json()).toEqual({identity:'second'});expect(f).toHaveBeenCalledTimes(2);
 });
 it('accounts for variables, locations and historical duration, validating calendar dates',()=>{
  expect(validateOpenMeteoRequest(url.replace('latitude=32','latitude=32,33').replace('longitude=-125','longitude=-125,-126')).estimatedWeight).toBe(2);
  const archive='https://archive-api.open-meteo.com/v1/archive?latitude=32&longitude=-125&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&start_date=2025-01-01&end_date=2025-12-31';
  expect(validateOpenMeteoRequest(archive).estimatedWeight).toBeCloseTo(.3*365/14);
  expect(()=>validateOpenMeteoRequest(archive.replace('2025-01-01','2025-02-30'))).toThrow();
 });
 it('requires verified Professional archive access and isolates development opt-in',async()=>{
  const archive=url.replace('api.open-meteo.com/v1/forecast','archive-api.open-meteo.com/v1/archive');expect((await fetchOpenMeteo(archive,{...env(),OPEN_METEO_PLAN:undefined})).status).toBe(503);
  const f=vi.fn(async(u:any,i:any)=>{expect(new URL(u).hostname).toBe('api.open-meteo.com');expect(i.headers['x-api-key']).toBeUndefined();return ok();});
  expect((await fetchOpenMeteo(url,{OPEN_METEO_MODE:'development-public',OPEN_METEO_DEVELOPMENT:'local-only'},{fetchImpl:f})).status).toBe(200);
 });
});

it('cancelling one coalesced caller does not abort another subscriber',async()=>{
 const e=env(),abort=new AbortController();let finish:(r:Response)=>void=()=>{};let transportSignal:AbortSignal|undefined;
 const f=vi.fn((_u:any,i:any)=>{transportSignal=i.signal;return new Promise<Response>(resolve=>{finish=resolve;});});
 const a=fetchOpenMeteo(url,e,{fetchImpl:f,signal:abort.signal});
 const b=fetchOpenMeteo(url,e,{fetchImpl:f});
 await vi.waitFor(()=>expect(f).toHaveBeenCalledTimes(1));await new Promise(r=>setTimeout(r,20));
 abort.abort();expect((await a).status).toBe(499);expect(transportSignal?.aborted).toBe(false);finish(ok());expect((await b).status).toBe(200);expect(f).toHaveBeenCalledTimes(1);
});

it('production request contexts cannot opt into public development endpoints',async()=>{
 const f=vi.spyOn(globalThis,'fetch');const response=await withOpenMeteoContext({env:{OPEN_METEO_MODE:'development-public',OPEN_METEO_DEVELOPMENT:'local-only'}},()=>openMeteoAwareFetch(url));expect(response.status).toBe(503);expect(f).not.toHaveBeenCalled();
});
