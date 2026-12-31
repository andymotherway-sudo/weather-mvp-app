// Bounded development verification. No .env reads, credential arguments or production writes.
import {loadTs} from './helpers/load-ts.mjs';
import {safeTransportDiagnostic} from './helpers/safe-transport-diagnostic.mjs';
const {fetchOpenMeteo,validateOpenMeteoRequest}=loadTs('omniwx-api/src/services/openMeteoProvider.ts');
const {buildOpenMeteoMarineForecastUrl,joinMarineWind}=loadTs('omniwx-api/src/services/marineForecast.ts');
const {adaptOpenMeteoMarineForecast}=loadTs('app/lib/nautical/openMeteoMarineAdapter.ts');
const key=process.env.OPEN_METEO_API_KEY;
if(!key){console.error('OPEN_METEO_API_KEY binding unavailable; zero requests. Run scripts/verify-openmeteo-interactive.ps1 in your terminal.');process.exitCode=2;}
else if(/[^\x21-\x7e]/.test(key)){
 console.log(JSON.stringify({verifiedAt:new Date().toISOString(),actualRequests:0,failure:'credential-input-format',instruction:'The input contains whitespace, control or non-ASCII characters. Re-enter only the API key at the hidden prompt. In Windows PowerShell, try right-click paste instead of Ctrl+V. No request was sent.'},null,2));
 process.exitCode=2;
}
else {
 const env={OPEN_METEO_MODE:'commercial',OPEN_METEO_PLAN:'professional',OPEN_METEO_API_KEY:key};
 const sites=[['Mesa',33.4152,-111.8315],['Payson',34.2309,-111.3251],['Flagstaff',35.1983,-111.6513],['Seattle',47.6062,-122.3321]];
 const marine=[['Pacific offshore',32,-125],['Atlantic offshore',36,-70],['Great Lakes',44,-87],['Unsupported inland Mesa',33.4152,-111.8315]];
 const jobs=[];
 for(const [location,lat,lon] of sites){
  jobs.push({location,family:'current-hourly-daily-astronomy',url:new URL(`https://customer-api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,wind_speed_10m,cloud_cover&hourly=cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,visibility,wind_speed_10m,wind_gusts_10m,relative_humidity_2m,precipitation,weather_code&daily=temperature_2m_max,temperature_2m_min,sunrise,sunset&forecast_days=7&timezone=GMT&wind_speed_unit=ms`)});
  jobs.push({location,family:'air-aerosols',url:new URL(`https://customer-air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&hourly=us_aqi,pm2_5,pm10,aerosol_optical_depth,dust&forecast_days=1&timezone=GMT`)});
 }
 jobs.push({location:'Four cities',family:'elevation',url:new URL(`https://customer-api.open-meteo.com/v1/elevation?latitude=${sites.map(s=>s[1]).join(',')}&longitude=${sites.map(s=>s[2]).join(',')}`)});
 const day=new Date(Date.now()-7*86400000).toISOString().slice(0,10);
 jobs.push({location:'Mesa',family:'archive',url:new URL(`https://customer-archive-api.open-meteo.com/v1/archive?latitude=33.4152&longitude=-111.8315&start_date=${day}&end_date=${day}&hourly=temperature_2m,cloud_cover,wind_speed_10m&timezone=GMT`)});
 for(const [location,lat,lon] of marine){
  const url=buildOpenMeteoMarineForecastUrl({lat,lon});jobs.push({location,family:'marine',url});
  const wind=new URL(url);wind.hostname='customer-api.open-meteo.com';wind.pathname='/v1/forecast';wind.searchParams.set('hourly','wind_speed_10m,wind_gusts_10m,wind_direction_10m');wind.searchParams.set('cell_selection','nearest');
  jobs.push({location,family:'marine-wind',url:wind});
 }
 const plannedWeight=jobs.reduce((n,j)=>n+validateOpenMeteoRequest(j.url).estimatedWeight,0);
 const entries=new Map(),cache={match:async r=>entries.get(r.url)?.clone(),put:async(r,v)=>{entries.set(r.url,v.clone());}};
 const reports=[],marineContracts=[],marineResponses=new Map();let actualRequests=0;
 let transport=null;
 const fetchImpl=async(...args)=>{
  actualRequests++;
  try{const r=await fetch(...args);transport={httpStatus:r.status};return r;}
  catch(e){transport=safeTransportDiagnostic(e);throw e;}
 };
 for(const job of jobs){
  const before=actualRequests;transport=null;
  const response=await fetchOpenMeteo(job.url,env,{cache,fetchImpl});
  const p=response.ok?await response.json():null;
  let failure=null;
  if(!response.ok){
   const safeReasons=new Set(['invalid-request','disabled','development-only','credentials-unavailable','plan-unverified','cancelled','invalid-configuration','cooldown','busy','provider-unavailable','empty-response','response-too-large','invalid-response','invalid-json','unavailable']);
   const error=await response.json().catch(()=>null);
   const reason=typeof error?.error==='string'?error.error.replace(/^open-meteo-/,''):'';
   failure=safeReasons.has(reason)?reason:'unclassified-failure';
  }
  if(job.family==='marine' && p)marineResponses.set(job.location,{payload:p,fetchedAt:response.headers.get('x-omni-fetched-at')});
  if(job.family==='marine-wind' && p && marineResponses.has(job.location)){
   const m=marineResponses.get(job.location);
   const payload=joinMarineWind(m.payload,p,m.fetchedAt,response.headers.get('x-omni-fetched-at'));
   const contract=adaptOpenMeteoMarineForecast({payload,requestedPoint:{lat:Number(job.url.searchParams.get('latitude')),lon:Number(job.url.searchParams.get('longitude'))},fetchedAt:m.fetchedAt});
   marineContracts.push({location:job.location,availability:contract.availability,hours:contract.hours.length,windMatchedHours:contract.hours.filter(h=>h.wind.speedKts!==null).length,freshness:contract.freshness,quality:contract.quality,sourceGrids:contract.sourceGrids});
  }
  const groups={};
  for(const group of ['current','hourly','daily']){
   if(!p?.[group])continue;const time=p[group].time;
   groups[group]={firstValid:Array.isArray(time)?time[0]:time,lastValid:Array.isArray(time)?time.at(-1):time,count:Array.isArray(time)?time.length:1,fields:Object.fromEntries((job.url.searchParams.get(group)??'').split(',').filter(Boolean).map(f=>{
    const values=Array.isArray(p[group][f])?p[group][f]:[p[group][f]];
    return [f,{unit:p[group+'_units']?.[f]??null,available:values.filter(v=>v!==null&&v!==undefined&&(typeof v==='string'||Number.isFinite(v))).length,total:values.length}];
   }))};
  }
  const replay=response.ok?await fetchOpenMeteo(job.url,env,{cache,fetchImpl}):null;
  reports.push({location:job.location,family:job.family,host:job.url.hostname,status:response.status,failure,transport,estimatedWeight:validateOpenMeteoRequest(job.url).estimatedWeight,measuredWeight:response.headers.get('x-omni-provider-weight'),returnedGrid:p?{lat:p.latitude,lon:p.longitude,elevation:p.elevation}:null,groups,cacheReplay:replay?.ok&&actualRequests===before+1});
  if(!response.ok)break; // Diagnose the first failure before spending more provider requests.
 }
 console.log(JSON.stringify({verifiedAt:new Date().toISOString(),plannedRequests:jobs.length,plannedWeight,attemptedEstimatedWeight:reports.reduce((n,r)=>n+r.estimatedWeight,0),actualRequests,reports,marineContracts},null,2));
 if(reports.some(r=>r.status!==200))process.exitCode=1;
}
