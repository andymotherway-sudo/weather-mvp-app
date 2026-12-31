import test from 'node:test';
import assert from 'node:assert/strict';
import {extractFunction} from './helpers/load-ts.mjs';
import {model,defaults} from './openmeteo-capacity.mjs';
import {spawnSync} from 'node:child_process';
import {safeTransportDiagnostic} from './helpers/safe-transport-diagnostic.mjs';
const file='omniwx-api/src/index.ts';
test('verifier rejects hidden-prompt control characters before fetch without exposing input',()=>{
 for(const key of ['fixture\u0016secret','fixture\nsecret','fixture\u2022secret',' fixture-secret']){
  const run=spawnSync(process.execPath,['scripts/openmeteo-verify-readonly.mjs'],{encoding:'utf8',env:{...process.env,OPEN_METEO_API_KEY:key}});
  assert.equal(run.status,2,run.stderr);
  const report=JSON.parse(run.stdout);
  assert.equal(report.actualRequests,0);assert.equal(report.failure,'credential-input-format');
  assert(!run.stdout.includes('fixture'));assert(!run.stdout.includes('secret'));
 }
});
test('native fetch invalid-header exception is safely classified without a network request',async()=>{
 try {
  await fetch('https://customer-api.open-meteo.com',{headers:{'x-api-key':'fixture\u0016secret'}});
  assert.fail('invalid header must reject');
 } catch(error){
  const report=safeTransportDiagnostic(error);
  assert.equal(report.errorCode,'UND_ERR_INVALID_ARG');assert.equal(report.errorType,'TypeError');
  assert(!JSON.stringify(report).includes('fixture'));
 }
});
test('safe diagnostics inspect nested connection failures without disclosing exception details',()=>{
 const secret='private-fixture-secret';
 const nested=new TypeError(secret,{cause:new AggregateError([{code:'ETIMEDOUT',message:secret,address:secret},{code:'ENETUNREACH',message:secret}])});
 const result=safeTransportDiagnostic(nested);
 assert.deepEqual(result.errorCodes,['ETIMEDOUT','ENETUNREACH']);
 assert(!JSON.stringify(result).includes(secret));
 assert.equal(safeTransportDiagnostic(new TypeError('Cannot convert '+secret+' to a ByteString')).errorCode,'invalid-header-value');
 assert.equal(safeTransportDiagnostic({name:'AbortError',message:secret}).errorCode,'request-aborted');
 const cyclic={code:secret,message:secret};cyclic.cause=cyclic;
 assert.equal(safeTransportDiagnostic(cyclic).errorCode,'unclassified-transport-error');
});
test('Extremes collects metric once and converts null/zero/nonzero without changing source time',async()=>{
 const urls=[];
 const fn=extractFunction(file,'fetchOpenMeteoCurrentBatch',{
  toOpenMeteoUrlBatch:extractFunction(file,'toOpenMeteoUrlBatch'),
  OPEN_METEO_TIMEOUT_MS:1000,LAND_TTL_SECONDS:900,
  fetchOpenMeteoCollection:async u=>{urls.push(u);return Response.json([{current:{time:'2026-12-30T12:00',temperature_2m:0,wind_speed_10m:0,wind_gusts_10m:null,precipitation:25.4}}]);},
  normalizeBatchList:x=>x,safeNum:v=>typeof v==='number'&&Number.isFinite(v)?v:null,
 });
 const points=[{lat:33,lon:-111}];const [c]=await fn(points,'C'),[f]=await fn(points,'F');
 assert.equal(urls[0],urls[1]);assert.equal(c.current.temperature_2m,0);assert.equal(f.current.temperature_2m,32);
 assert.equal(f.current.wind_speed_10m,0);assert.equal(f.current.wind_gusts_10m,null);assert(Math.abs(f.current.precipitation-1)<1e-12);assert.equal(f.updatedAtIso,c.updatedAtIso);
});
test('optimization estimates preserve unaffected categories and disclose baseline separately',()=>{
 const before=model(10000,'expected'),after=model(10000,'expected',defaults,true);
 assert(after.weightedMonthly<before.weightedMonthly);
 for(const k of ['forecast','marine','historical','widget'])assert.equal(after.categories[k].weightedDaily,before.categories[k].weightedDaily);
 const noReuse=structuredClone(defaults);noReuse.optimization.extremesAdditionalReuse=0;noReuse.optimization.astroGridAdditionalReuse=0;
 assert.equal(model(10000,'expected',noReuse,true).weightedMonthly,before.weightedMonthly);
 assert(defaults.mau.includes(40000));assert.equal(defaults.openMeteoUsd,99);
});
test('astronomy reuses a UTC-day query while selecting the exact requested hour and preserving missing clouds',async()=>{
 const requests=[];
 const fn=extractFunction(file,'fetchSkyImageGridPointsPass',{
  chooseSkySamplingPlan:()=>({sourceStepDeg:.1,maxRegionalPts:16}),
  buildRegularGrid:()=>({pts:[{lat:33.4,lon:-111.8}],stepUsed:.1}),midpoint:(a,b)=>(a+b)/2,
  dedupeGridPoints:x=>x,chunkArray:x=>[x],OPEN_METEO_SKYGRID_TIMEOUT_MS:1000,
  buildUtcHourWindow:offset=>({startHourIso:`2026-12-30T0${offset}:00`}),
  safeNum:v=>typeof v==='number'&&Number.isFinite(v)?v:null,
  fetchOpenMeteoPointBatch:async u=>{requests.push(u);return Response.json([{hourly:{time:['2026-12-30T00:00','2026-12-30T01:00'],cloud_cover:[null,0]}}]);},
 });
 const args={bounds:{south:33,north:34,west:-112,east:-111},zoom:8,mode:'regional',density:'balanced',batchSize:16};
 const a=await fn({...args,hourOffset:0}),b=await fn({...args,hourOffset:1});
 assert.equal(requests[0],requests[1]);assert.equal(a.points[0].cloudTotal,null);assert.equal(b.points[0].cloudTotal,0);assert.equal(b.points[0].lat,33.4);
 assert.equal(new URL(requests[0]).searchParams.get('end_hour'),'2026-12-30T23:00');
});
test('development verifier is bounded, replays caches and exercises the existing marine contract without network access',()=>{
 const run=spawnSync(process.execPath,['--input-type=module','-e',`
  globalThis.fetch=async()=>Response.json({latitude:32,longitude:-125,hourly:{time:['2026-12-30T00:00'],wave_height:[null]}});
  console.info=()=>{};
  await import('./scripts/openmeteo-verify-readonly.mjs');
 `],{encoding:'utf8',env:{...process.env,OPEN_METEO_API_KEY:'fixture-verifier-only'}});
 assert.equal(run.status,0,run.stderr);
 const report=JSON.parse(run.stdout);assert.equal(report.plannedRequests,18);assert.equal(report.actualRequests,18);
 assert(Math.abs(report.plannedWeight-25.8)<1e-9);assert(report.reports.every(r=>r.cacheReplay));assert.equal(report.marineContracts.length,4);
 assert(report.marineContracts.every(c=>c.availability==='out_of_coverage'));
});
test('verifier stops at the first transport failure and reports only an allowlisted diagnostic',()=>{
 const run=spawnSync(process.execPath,['--input-type=module','-e',`
  globalThis.fetch=async()=>{throw new TypeError('private fixture-verifier-only detail',{cause:{code:'ECONNRESET',message:'private'}});};
  await import('./scripts/openmeteo-verify-readonly.mjs');
 `],{encoding:'utf8',env:{...process.env,OPEN_METEO_API_KEY:'fixture-verifier-only'}});
 assert.equal(run.status,1);assert(!run.stdout.includes('fixture-verifier-only'));assert(!run.stdout.includes('private'));
 const report=JSON.parse(run.stdout);assert.equal(report.actualRequests,1);assert.equal(report.reports.length,1);
 assert.equal(report.reports[0].transport.errorCode,'ECONNRESET');assert.equal(report.reports[0].failure,'unavailable');
 assert.equal(report.attemptedEstimatedWeight,1.7);
});
