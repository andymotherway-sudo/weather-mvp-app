import { AsyncLocalStorage } from 'node:async_hooks';
import { retryAfterSeconds } from './weatherPowerGatewayClient';

export type OpenMeteoEnv = {
  OPEN_METEO_MODE?: string;
  OPEN_METEO_API_KEY?: string;
  OPEN_METEO_MARINE_API_KEY?: string;
  OPEN_METEO_PLAN?: string;
  OPEN_METEO_CACHE_NAMESPACE?: string;
  OPEN_METEO_DEVELOPMENT?: string;
};
type Context = { env: OpenMeteoEnv; localDevelopment?: boolean; cache?: Pick<Cache,'match'|'put'>; waitUntil?: (task:Promise<unknown>)=>void };
const context = new AsyncLocalStorage<Context>();
export function withOpenMeteoContext<T>(ctx: Context, work:()=>T): T { return context.run(ctx,work); }
export const openMeteoContextOptions = () => ({cache:context.getStore()?.cache,waitUntil:context.getStore()?.waitUntil});

/** Internal collection policy only; never derived from a public query parameter. */
export function fetchOpenMeteoCollection(input:string|URL, signal:AbortSignal, ttlSeconds:number) {
  const ctx=context.getStore();
  if(!ctx)return Promise.resolve(fail(503,'context-unavailable'));
  return fetchOpenMeteo(input,ctx.env,{...openMeteoContextOptions(),signal,ttlSeconds});
}

/** Exact-coordinate reuse across overlapping batches; no snapping or score caching. */
export async function fetchOpenMeteoPointBatch(input:string|URL, signal:AbortSignal):Promise<Response> {
  if(signal.aborted)return fail(499,'cancelled',1);
  const ctx=context.getStore();
  if(!ctx || ctx.env.OPEN_METEO_MODE!=='commercial' || !ctx.env.OPEN_METEO_API_KEY?.trim())
    return fail(503,'credentials-unavailable');
  let parsed:ReturnType<typeof validateOpenMeteoRequest>;
  try{parsed=validateOpenMeteoRequest(input);}catch{return fail(400,'invalid-request');}
  const url=parsed.url;
  const lat=url.searchParams.get('latitude')!.split(',');
  const lon=url.searchParams.get('longitude')!.split(',');
  // Internal astronomy caller uses at most 16 points. Keep cache fan-out bounded.
  if(parsed.route.family!=='forecast' || lat.length>16)return fail(400,'invalid-request');
  const keys=await Promise.all(lat.map(async(value,i)=>{
    const point=new URL(url);point.searchParams.set('latitude',value);point.searchParams.set('longitude',lon[i]);
    const identity=`points-v1:${ctx.env.OPEN_METEO_MODE}:${ctx.env.OPEN_METEO_CACHE_NAMESPACE??'v1'}:${point.href}`;
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(identity)))).map(b=>b.toString(16).padStart(2,'0')).join('');
    return new Request(`https://cache.omniwx.internal/openmeteo/points/${hash}`);
  }));
  const rows:any[]=await Promise.all(keys.map(async key=>{
    try{const hit=await ctx.cache?.match(key);if(hit)return await hit.json();}catch{/* Miss. */}
    return null;
  }));
  const missing=rows.flatMap((r,i)=>r===null?[i]:[]);
  if(missing.length){
    const request=new URL(url);request.searchParams.set('latitude',missing.map(i=>lat[i]).join(','));request.searchParams.set('longitude',missing.map(i=>lon[i]).join(','));
    const response=await fetchOpenMeteo(request,ctx.env,{...openMeteoContextOptions(),signal});
    if(!response.ok)return response;
    const payload:any=await response.json();
    const fetchedAt=Date.parse(response.headers.get('x-omni-fetched-at')??'');
    const remainingTtl=Number.isFinite(fetchedAt)?Math.max(0,120-Math.ceil((Date.now()-fetchedAt)/1000)):0;
    const received=Array.isArray(payload)?payload:Array.isArray(payload?.results)?payload.results:[payload];
    // A truncated batch has ambiguous row association: never cache it under wrong coordinates.
    if(received.length!==missing.length)return fail(502,'incomplete-batch');
    await Promise.all(missing.map(async(i,j)=>{
      rows[i]=received[j];
      if(!received[j]?.hourly?.time || remainingTtl<=0)return;
      try{await ctx.cache?.put(keys[i],new Response(JSON.stringify(received[j]),{headers:{'content-type':'application/json','cache-control':`public,max-age=${remainingTtl}`}}));}catch{/* Bounded provider transport still applies. */}
    }));
  }
  return new Response(JSON.stringify(rows),{headers:{'content-type':'application/json'}});
}

/** Partition mixed-provider JSON caches on activation; radar assets are untouched. */
export function openMeteoCacheKey(request:Request) {
  const env=context.getStore()?.env;
  if(!env) return request;
  const url=new URL(request.url);
  if(!/openmeteo|\/api\/current|\/home\/|astro|marine\/(conditions|forecast|extremes)|almanac|climat|air-quality|aerosol|extremes|wind|fire\/context/i.test(url.pathname) || /radar|mrms|level3/i.test(url.pathname))return request;
  url.searchParams.set('_om_access',`${env.OPEN_METEO_MODE??'disabled'}:${env.OPEN_METEO_CACHE_NAMESPACE??'v1'}`);
  return new Request(url,{method:'GET'});
}

const forecast = 'temperature_2m,apparent_temperature,relative_humidity_2m,relativehumidity_2m,dew_point_2m,dewpoint_2m,precipitation,precipitation_probability,rain,showers,snowfall,snow_depth,weather_code,weathercode,cloud_cover,cloudcover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,visibility,wind_speed_10m,windspeed_10m,wind_gusts_10m,windgusts_10m,wind_direction_10m,winddirection_10m,pressure_msl,surface_pressure,is_day,uv_index,uv_index_clear_sky,cape,freezing_level_height,boundary_layer_height';
const daily = 'cloud_cover_mean,dew_point_2m_max,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,precipitation_probability_max,precipitation_sum,rain_sum,snowfall_sum,weather_code,weathercode,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant,winddirection_10m_dominant,sunrise,sunset,daylight_duration,sunshine_duration,uv_index_max,uv_index_clear_sky_max';
export const MARINE_FIELDS = 'wave_height,wave_direction,wave_period,wave_peak_period,wind_wave_height,wind_wave_direction,wind_wave_period,wind_wave_peak_period,swell_wave_height,swell_wave_direction,swell_wave_period,swell_wave_peak_period,secondary_swell_wave_height,secondary_swell_wave_direction,secondary_swell_wave_period,sea_surface_temperature,ocean_current_velocity,ocean_current_direction,sea_level_height_msl';
const air = 'us_aqi,european_aqi,pm2_5,pm10,ozone,nitrogen_dioxide,carbon_monoxide,sulphur_dioxide,aerosol_optical_depth,dust,uv_index';
const routes = {
  'api.open-meteo.com': { host:'customer-api.open-meteo.com', paths:['/v1/forecast','/v1/gfs','/v1/ecmwf','/v1/dwd-icon','/v1/elevation'], family:'forecast' },
  'marine-api.open-meteo.com': { host:'customer-marine-api.open-meteo.com', paths:['/v1/marine'], family:'marine' },
  'air-quality-api.open-meteo.com': { host:'customer-air-quality-api.open-meteo.com', paths:['/v1/air-quality'], family:'air' },
  'archive-api.open-meteo.com': { host:'customer-archive-api.open-meteo.com', paths:['/v1/archive'], family:'archive' },
  'geocoding-api.open-meteo.com': { host:'customer-geocoding-api.open-meteo.com', paths:['/v1/search'], family:'geocoding' },
} as const;
const groups=['current','hourly','daily'];
const queryKeys=new Set('latitude,longitude,current,hourly,daily,timezone,temperature_unit,wind_speed_unit,precipitation_unit,length_unit,forecast_days,past_days,forecast_hours,past_hours,start_date,end_date,start_hour,end_hour,models,cell_selection,timeformat,name,count,language,format'.split(','));
const fail=(status:number,reason:string,retry=60)=>new Response(JSON.stringify({ok:false,error:`open-meteo-${reason}`}),{status,headers:{'content-type':'application/json','cache-control':'no-store','retry-after':String(retry)}});

export function validateOpenMeteoRequest(input: string | URL) {
  const url=new URL(input);
  const route=Object.entries(routes).find(([host,r])=>url.hostname===host || url.hostname===r.host)?.[1];
  if(url.protocol!=='https:' || url.port || url.username || url.password || url.hash || !route || !(route.paths as readonly string[]).includes(url.pathname)) throw Error('invalid-destination');
  if(url.href.length>32000) throw Error('request-too-large');
  for(const [key] of url.searchParams) if(!queryKeys.has(key) || url.searchParams.getAll(key).length!==1) throw Error('invalid-parameter');
  let locations=1,variables=0;
  if(route.family==='geocoding') {
    const name=url.searchParams.get('name') ?? '';
    if(name.length<1 || name.length>120) throw Error('invalid-name');
    if(url.searchParams.has('count') && !/^(?:[1-9]|1[0-9]|20)$/.test(url.searchParams.get('count')!)) throw Error('invalid-count');
  } else {
    const lists=['latitude','longitude'].map((key,i)=>{
      const raw=url.searchParams.get(key)?.split(',') ?? [];
      if(!raw.length || raw.length>(url.pathname.endsWith('/elevation')?100:220) || raw.some(s=>!s.trim() || !Number.isFinite(Number(s)) || Math.abs(Number(s))>(i?180:90))) throw Error('invalid-coordinates');
      const values=raw.map(Number);url.searchParams.set(key,values.join(','));return values;
    });
    if(lists[0].length!==lists[1].length) throw Error('invalid-coordinates');
    locations=lists[0].length;
    for(const group of groups) {
      if(!url.searchParams.has(group)) continue;
      const allowed=new Set((route.family==='marine'?MARINE_FIELDS:route.family==='air'?air:group==='daily'?daily:forecast).split(','));
      const names=[...new Set(url.searchParams.get(group)!.split(','))].sort();
      if(names.length>64 || names.some(n=>!allowed.has(n))) throw Error('invalid-variables');
      variables+=names.length;url.searchParams.set(group,names.join(','));
    }
    if(!variables && !url.pathname.endsWith('/elevation')) throw Error('missing-variables');
  }
  for(const [key,max] of [['forecast_days',16],['past_days',92],['forecast_hours',384],['past_hours',2208]] as const) {
    const raw=url.searchParams.get(key);
    if(raw!==null && (!/^\d+$/.test(raw) || Number(raw)>max)) throw Error('invalid-range');
  }
  const enums:Record<string,string[]>={temperature_unit:['celsius','fahrenheit'],wind_speed_unit:['kmh','ms','mph','kn'],precipitation_unit:['mm','inch'],length_unit:['metric','imperial'],cell_selection:['land','sea','nearest'],timeformat:['iso8601','unixtime'],format:['json']};
  for(const [key,allowed] of Object.entries(enums)) if(url.searchParams.has(key) && !allowed.includes(url.searchParams.get(key)!)) throw Error('invalid-units');
  const tz=url.searchParams.get('timezone');
  if(tz && !['auto','GMT','UTC'].includes(tz)){try{new Intl.DateTimeFormat('en',{timeZone:tz});}catch{throw Error('invalid-timezone');}}
  const models=url.searchParams.get('models')?.split(',') ?? ['best_match'];
  if(models.length>3 || models.some(m=>!['best_match','gfs_seamless','ecmwf_ifs025','icon_seamless'].includes(m))) throw Error('invalid-model');
  let days=Number(url.searchParams.get('forecast_days') ?? (route.family==='air'?5:7))+Number(url.searchParams.get('past_days') ?? 0);
  if(url.searchParams.has('forecast_hours')) days=(Number(url.searchParams.get('forecast_hours'))+Number(url.searchParams.get('past_hours') ?? 0))/24;
  for(const [start,end,pattern] of [['start_date','end_date',/^\d{4}-\d{2}-\d{2}$/],['start_hour','end_hour',/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/]] as const) {
    const a=url.searchParams.get(start),b=url.searchParams.get(end);
    if(a!==null || b!==null){
      if(!a || !b || !pattern.test(a) || !pattern.test(b)) throw Error('invalid-dates');
      const from=Date.parse(a+(start==='start_hour'?'Z':'T00:00Z')),to=Date.parse(b+(start==='start_hour'?'Z':'T00:00Z'));
      if(!Number.isFinite(from) || !Number.isFinite(to) || to<from || to-from>(route.family==='archive'?15000:108)*86400000) throw Error('invalid-dates');
      if(new Date(from).toISOString().slice(0,a.length)!==a || new Date(to).toISOString().slice(0,b.length)!==b) throw Error('invalid-dates');
      days=(to-from)/86400000+(start==='start_date'?1:1/24);
    }
  }
  url.searchParams.sort();
  const estimatedWeight=url.pathname.endsWith('/elevation')?locations:locations*Math.max(1,variables*models.length/10*Math.max(1,days/14));
  if(estimatedWeight>1000 || (route.family==='archive' && url.searchParams.has('hourly') && days>366))throw Error('request-too-large');
  return {url,route,locations,estimatedWeight};
}

// Share plain buffered data, never a request-owned Cloudflare response stream.
type Snapshot={body:string;status:number;headers:[string,string][]};
type Pending={promise:Promise<Snapshot>;cancel:()=>void;subscribers:number};
type State={pending:Map<string,Pending>; active:number; cooldown:number};
const states=new WeakMap<OpenMeteoEnv,State>();
function subscribe(pending:Pending,signal?:AbortSignal|null):Promise<Response> {
  pending.subscribers++;
  return new Promise(resolve=>{
    let settled=false;
    const finish=(response:Response,cancelled=false)=>{
      if(settled)return;
      settled=true;signal?.removeEventListener('abort',cancel);
      pending.subscribers--;if(cancelled && !pending.subscribers)pending.cancel();
      resolve(response);
    };
    const cancel=()=>finish(fail(499,'cancelled',1),true);
    if(signal?.aborted){cancel();return;}
    signal?.addEventListener('abort',cancel,{once:true});
    pending.promise.then(r=>finish(new Response(r.body,{status:r.status,headers:r.headers})),()=>finish(fail(502,'unavailable')));
  });
}
export async function fetchOpenMeteo(input:string|URL, env:OpenMeteoEnv, options: {signal?:AbortSignal|null; fetchImpl?:typeof fetch; cache?:Pick<Cache,'match'|'put'>; waitUntil?:(p:Promise<unknown>)=>void; ttlSeconds?:number}={}) {
  let parsed:ReturnType<typeof validateOpenMeteoRequest>;
  try{parsed=validateOpenMeteoRequest(input);}catch{return fail(400,'invalid-request');}
  const mode=env.OPEN_METEO_MODE;
  if(mode!=='commercial' && mode!=='development-public') return fail(503,'disabled');
  if(mode==='development-public' && env.OPEN_METEO_DEVELOPMENT!=='local-only') return fail(503,'development-only');
  if(mode==='development-public' && context.getStore() && !context.getStore()?.localDevelopment) return fail(503,'development-only');
  const key=env.OPEN_METEO_API_KEY;
  if(mode==='commercial' && !key?.trim()) return fail(503,'credentials-unavailable');
  if(mode==='commercial' && parsed.route.family==='archive' && env.OPEN_METEO_PLAN!=='professional') return fail(503,'plan-unverified');
  if(options.signal?.aborted) return fail(499,'cancelled',1);
  const originalHost=Object.entries(routes).find(([,r])=>r===parsed.route)![0];
  parsed.url.hostname=mode==='commercial'?parsed.route.host:originalHost;
  const namespace=env.OPEN_METEO_CACHE_NAMESPACE ?? 'v1';
  if(!/^[a-zA-Z0-9_-]{1,40}$/.test(namespace)) return fail(503,'invalid-configuration');
  const collectionTtl=options.ttlSeconds===900?900:120;
  const identity=`${namespace}:${mode}:${collectionTtl}:${parsed.url.href}`;
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(identity)))).map(b=>b.toString(16).padStart(2,'0')).join('');
  const cacheKey=new Request(`https://cache.omniwx.internal/openmeteo/${namespace}/${mode}/${hash}`);
  try{const hit=await options.cache?.match(cacheKey);if(hit)return hit;}catch{/* A cache outage must still use bounded admission. */}
  let state=states.get(env);if(!state){state={pending:new Map(),active:0,cooldown:0};states.set(env,state);}
  const existing=state.pending.get(identity);if(existing)return subscribe(existing,options.signal);
  if(state.cooldown>Date.now()) return fail(429,'cooldown',Math.ceil((state.cooldown-Date.now())/1000));
  if(state.pending.size>=32) return fail(429,'busy',5);
  const shared=state;
  const controller=new AbortController();
  let abandoned=false;
  const task=(async()=>{
    const started=Date.now();
    while(shared.active>=2 && !abandoned && Date.now()-started<2000) await new Promise(r=>setTimeout(r,25));
    if(abandoned)return fail(499,'cancelled',1);
    if(shared.active>=2)return fail(429,'busy',5);
    if(shared.cooldown>Date.now())return fail(429,'cooldown',Math.ceil((shared.cooldown-Date.now())/1000));
    shared.active++;
    const abort=()=>controller.abort();
    const timer=setTimeout(abort,8500);
    // Abort in the transport owner's I/O context, not a different subscriber's.
    const cancellation=setInterval(()=>{if(abandoned)abort();},25);
    try{
      const response=await (options.fetchImpl ?? globalThis.fetch)(parsed.url,{method:'GET',redirect:'manual',signal:controller.signal,headers:{accept:'application/json',...(mode==='commercial'?{'x-api-key':key!}:{})}});
      if(!response.ok){
        await response.body?.cancel();
        const delay=retryAfterSeconds(response.headers.get('retry-after'),Date.now(),response.status===403?3600:response.status===429?60:15);
        if(response.status===429 || response.status===403 || response.status>=500)shared.cooldown=Date.now()+delay*1000;
        return fail(response.status>=300 && response.status<400?502:response.status,'provider-unavailable',delay);
      }
      const reader=response.body?.getReader();if(!reader)return fail(502,'empty-response');
      let size=0;const chunks:Uint8Array[]=[];
      while(true){const r=await reader.read();if(r.done)break;size+=r.value.length;if(size>8_000_000){await reader.cancel();return fail(502,'response-too-large');}chunks.push(r.value);}
      const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
      const text=new TextDecoder().decode(bytes);
      // Never reflect an echoed credential, including a provider's JSON error.
      if(mode==='commercial' && key && text.includes(key))return fail(502,'invalid-response');
      let payload:any;try{payload=JSON.parse(text);}catch{return fail(502,'invalid-json');}
      if(mode==='commercial' && key && JSON.stringify(payload).includes(key))return fail(502,'invalid-response');
      if(!payload || typeof payload!=='object' || payload.error)return fail(502,'invalid-response');
      const ttl=parsed.route.family==='archive'?86400:parsed.route.family==='geocoding'?86400:parsed.route.family==='forecast'?collectionTtl:300;
      const headers=new Headers({'content-type':'application/json','cache-control':`public,max-age=${ttl}`,'x-omni-provider':'open-meteo','x-omni-provider-access':mode,'x-omni-attribution':'Weather data by Open-Meteo.com','x-omni-fetched-at':new Date().toISOString()});
      const measured=Number(response.headers.get('x-ratelimit-cost'));
      if(response.headers.has('x-ratelimit-cost') && Number.isFinite(measured))headers.set('x-omni-provider-weight',String(measured));
      console.info(JSON.stringify({event:'open-meteo-usage',family:parsed.route.family,locations:parsed.locations,estimatedWeight:parsed.estimatedWeight,measuredWeight:response.headers.has('x-ratelimit-cost') && Number.isFinite(measured)?measured:null,status:response.status,bytes:size,durationMs:Date.now()-started}));
      const out=new Response(text,{headers});
      if(options.cache){const put=options.cache.put(cacheKey,out.clone()).catch(()=>undefined);if(options.waitUntil)options.waitUntil(put);else await put;}
      return out;
    }catch{return fail(controller.signal.aborted?504:502,'unavailable',15);}
    finally{clearTimeout(timer);clearInterval(cancellation);shared.active--;}
  })().then(async r=>({body:await r.text(),status:r.status,headers:Array.from(r.headers.entries())})).finally(()=>shared.pending.delete(identity));
  options.waitUntil?.(task.then(()=>undefined));
  const pending={promise:task,cancel:()=>{abandoned=true;},subscribers:0};
  state.pending.set(identity,pending);return subscribe(pending,options.signal);
}

/** Lexical transport boundary for the legacy Worker; other providers unchanged. */
export const openMeteoAwareFetch:typeof fetch=async(input,init)=>{
  const url=new URL(input instanceof Request?input.url:String(input));
  if(url.hostname!=='open-meteo.com' && !url.hostname.endsWith('.open-meteo.com'))return globalThis.fetch(input,init);
  const ctx=context.getStore();
  if(!ctx)return fail(503,'context-unavailable');
  if((init?.method ?? (input instanceof Request?input.method:'GET'))!=='GET')return fail(405,'method-not-allowed');
  return fetchOpenMeteo(url,ctx.env,{signal:init?.signal ?? (input instanceof Request?input.signal:undefined),cache:ctx.cache,waitUntil:ctx.waitUntil});
};
