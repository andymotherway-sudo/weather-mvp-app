import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const defaults = JSON.parse(readFileSync(new URL('./weatherpower-capacity-assumptions.json', import.meta.url),'utf8'));
const excess = (value,included,rate) => Math.max(0,value-included)/1e6*rate;
// DO documentation bills excess compute in whole million-unit increments.
const doExcess = (value,included,rate) => Math.ceil(Math.max(0,value-included)/1e6)*rate;
export function model(mau, profile, a=defaults) {
  const p=a.profiles[profile];
  const dau=mau*p.dauMau, sessions=dau*p.sessionsPerDau;
  const tiles=sessions*p.tilesPerSession, workerTiles=tiles*(1-p.deviceHit);
  const histories=sessions*p.historyRequestsPerSession;
  const doTiles=workerTiles*(1-p.edgeHit), doHistories=histories*(1-p.historyEdgeHit);
  const coldTiles=doTiles*(1-p.sharedHit), coldHistories=doHistories*(1-p.historySharedHit);
  const worker=workerTiles+histories, durable=doTiles+doHistories, cold=coldTiles+coldHistories;
  const hops=cold*a.hopsPerColdResource, cpu=worker*a.days*a.workerCpuMs;
  const reads=durable*a.days*a.gatewayReadRowsPerRequest;
  const writes=((durable-cold)*a.gatewayWriteRowsPerHit+cold*a.gatewayWriteRowsPerMiss)*a.days;
  const prices=a.price;
  const marginalUsage=excess(worker*a.days,prices.workerIncluded,prices.workerPerMillion)
    +excess(cpu,prices.cpuMsIncluded,prices.cpuPerMillionMs)
    +doExcess(durable*a.days,prices.doIncluded,prices.doPerMillion)
    +doExcess(a.gatewayGbSecondsMonthlyUpperBound,prices.doGbSecondsIncluded,prices.doPerMillionGbSeconds)
    +excess(reads,prices.readRowsIncluded,prices.readPerMillion)
    +excess(writes,prices.writeRowsIncluded,prices.writePerMillion)
    +Math.max(0,a.gatewayStoredGb-prices.storageGbIncluded)*prices.storagePerGb;
  // Upper allocation: other app workloads have already consumed all allowances.
  const allowancesConsumed=worker*a.days/1e6*prices.workerPerMillion+cpu/1e6*prices.cpuPerMillionMs
    +Math.ceil(durable*a.days/1e6)*prices.doPerMillion+Math.ceil(a.gatewayGbSecondsMonthlyUpperBound/1e6)*prices.doPerMillionGbSeconds
    +reads/1e6*prices.readPerMillion+writes/1e6*prices.writePerMillion+a.gatewayStoredGb*prices.storagePerGb;
  const peakHops=hops*p.burstFraction/p.burstSeconds;
  const peakCold=cold*p.burstFraction/p.burstSeconds;
  const peakDo=durable*p.burstFraction/p.burstSeconds;
  const cachedTiles=Math.min(a.gatewayCacheRows,Math.floor(a.gatewayCacheBytes/a.tileBytes));
  return { profile,mau,dau,peakConcurrent:Math.ceil(dau*p.peakConcurrentDau),sessionsPerDay:sessions,
    appTilesPerDay:tiles,workerPerDay:worker,doPerDay:durable,coldTilesPerDay:coldTiles,upstreamHopsPerDay:hops,
    edgeHit:p.edgeHit,sharedHit:p.sharedHit,workerTileOriginAvoidance:1-coldTiles/workerTiles,
    clientGbMonth:(workerTiles*a.tileBytes+histories*a.historyBytes)*a.days/1e9,
    upstreamGbMonth:(coldTiles*a.tileBytes+coldHistories*a.historyBytes)*a.days/1e9,
    workerCpuMsMonth:cpu,sqlReadsMonth:reads,sqlWritesMonth:writes,doGbSecondsMonthUpper:a.gatewayGbSecondsMonthlyUpperBound,
    costUsd:prices.baseUsd+marginalUsage,costAllowancesConsumedUsd:prices.baseUsd+allowancesConsumed,
    costPerMau:(prices.baseUsd+marginalUsage)/mau,incrementalProviderUsd:null,
    peakHops,peakDo,peakCold,estimatedCacheTurnoverHours:Math.min(24,24*cachedTiles/Math.max(1,coldTiles)),
    hopBudgetExceeded:peakHops>a.gatewayHopsPerSecond,
    concurrencyBudgetExceeded:peakCold*a.coldResourceLatencySeconds>a.gatewayConcurrent,
    doSoftLimitExceeded:peakDo>1000,
    retentionPressure:coldTiles>cachedTiles,
    caveat:'Offered workload; overload rows are not achievable-delivery predictions. Hit rates and CPU/SQL are assumptions.' };
}

/** Deterministic discrete-event cache model: no network and no provider traffic. */
export function simulate({users=1,regions=1,edges=1,frames=15,products=1,views=1,tiles=8,loops=2,rounds=1,warm=false,capacity=10737,evictDevice=false}) {
  const shared=new Map(), edge=new Map(), devices=new Map();
  const stats={logicalTiles:0,deviceHits:0,worker:0,edgeHits:0,gateway:0,sharedHits:0,coalesced:0,origin:0,evictions:0};
  const events=[];
  for(let round=0;round<rounds;round++) for(let loop=0;loop<loops;loop++) for(let f=0;f<frames;f++) {
    for(let u=0;u<users;u++) for(let p=0;p<products;p++) for(let v=0;v<views;v++) for(let t=0;t<tiles;t++) {
      // Each round introduces one new frame, retaining the overlapping history.
      events.push({slot:`${round}:${loop}:${f}`,u,edge:u%edges,key:`${u%regions}:${p}:${v}:${f+round}:${t}`});
    }
  }
  // Warm case starts with only the shared cache primed (new devices/edge POPs).
  if(warm) for(const e of events) {shared.delete(e.key);shared.set(e.key,true);if(shared.size>capacity) shared.delete(shared.keys().next().value);}
  let slot='', pending=new Map();
  const finish=()=>{for(const [key,edgeKeys] of pending){shared.set(key,true);for(const e of edgeKeys)edge.set(e,true);if(shared.size>capacity){shared.delete(shared.keys().next().value);stats.evictions++;}}pending=new Map();};
  for(const e of events) {
    if(e.slot!==slot){finish();slot=e.slot;if(evictDevice)devices.clear();}
    stats.logicalTiles++;
    const deviceKey=`${e.u}:${e.key}`,edgeKey=`${e.edge}:${e.key}`;
    if(devices.has(deviceKey)){stats.deviceHits++;continue;} devices.set(deviceKey,true);
    stats.worker++;
    if(edge.has(edgeKey)){stats.edgeHits++;continue;}
    // A same-slot miss reaches the gateway until the upstream completes.
    stats.gateway++;
    if(shared.has(e.key)){stats.sharedHits++;shared.delete(e.key);shared.set(e.key,true);edge.set(edgeKey,true);}
    else if(pending.has(e.key)){stats.coalesced++;pending.get(e.key).add(edgeKey);}
    else {stats.origin++;pending.set(e.key,new Set([edgeKey]));}
  }
  finish();
  return {...stats,originAvoided:stats.worker-stats.origin,relief:stats.worker?1-stats.origin/stats.worker:0,
    caveat:'Logical reuse simulation, not latency or real edge/device eviction measurement. Same-slot requests arrive before cold fetch completion.'};
}

export const scenarios = {
  A:{users:1,frames:15,loops:2,tiles:8},
  B:{users:1,frames:30,products:3,views:2,tiles:8,loops:3,rounds:2},
  C:{users:1,frames:45,products:5,views:4,tiles:12,loops:4,rounds:3,evictDevice:true},
  D:{users:1000,regions:1,edges:8,frames:15,tiles:8,loops:2,rounds:2},
  E:{users:1000,regions:100,edges:30,frames:15,products:2,views:2,tiles:8,loops:2},
};
export function economics(row, conversion, a=defaults) {
  const subscribers=row.mau*conversion,gross=subscribers*a.subscriptionUsd,marketplace=gross*a.marketplaceFraction;
  return {profile:row.profile,mau:row.mau,conversion,subscribers,gross,marketplace,radarUsd:row.costUsd,
    radarPerMau:row.costPerMau,radarPerSubscriber:row.costUsd/subscribers,remaining:gross-marketplace-row.costUsd,
    remainingAllowancesConsumed:gross-marketplace-row.costAllowancesConsumedUsd};
}
const csv=rows=>[Object.keys(rows[0]).join(','),...rows.map(row=>Object.values(row).map(v=>JSON.stringify(v ?? 'unknown')).join(','))].join('\n')+'\n';
const table=(headers,rows)=>[headers,headers.map(()=>'---'),...rows].map(row=>'| '+row.join(' | ')+' |').join('\n');
const money=value=>'$'+value.toFixed(2);
if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const output=process.argv[2] ?? 'builds/phase2b-capacity';
  const a=process.argv[3] ? JSON.parse(readFileSync(process.argv[3],'utf8')) : defaults;
  mkdirSync(output,{recursive:true});
  const rows=Object.keys(a.profiles).flatMap(profile=>a.mau.map(mau=>model(mau,profile,a)));
  const simulations=Object.entries(scenarios).flatMap(([name,config])=>[false,true].map(warm=>({scenario:name,warm,...simulate({...config,warm})})));
  writeFileSync(path.join(output,'capacity.csv'),csv(rows));
  writeFileSync(path.join(output,'economics.csv'),csv(rows.flatMap(row=>a.conversions.map(c=>economics(row,c,a)))));
  writeFileSync(path.join(output,'simulations.json'),JSON.stringify(simulations,null,2)+'\n');
  writeFileSync(path.join(output,'assumptions.json'),JSON.stringify(a,null,2)+'\n');
  writeFileSync(path.join(output,'tables.md'), '# Calculated radar workload and cost tables\n\nGenerated from editable assumptions; not measured capacity or an invoice. Overloaded rows price offered demand hypothetically, not delivered traffic. See the parent analysis for limitations.\n\n'
    +table(['MAU','Conservative/mo','Expected/mo','Heavy/mo'],a.mau.map(mau=>[mau,...Object.keys(a.profiles).map(p=>money(model(mau,p,a).costUsd))]))
    +'\n\n'+table(['Profile','MAU','DAU','Peak concurrent','Sessions/day','Worker/day','DO/day','Upstream hops/day','Burst hops/s','Retention pressure'],rows.map(r=>[r.profile,r.mau,r.dau,r.peakConcurrent,r.sessionsPerDay,Math.round(r.workerPerDay),Math.round(r.doPerDay),Math.round(r.upstreamHopsPerDay),r.peakHops.toFixed(2),r.retentionPressure?'yes':'no']))
    +'\n\n'+table(['MAU','Paid conversion','Subscribers','Gross/mo','Store deduction','Expected radar/mo','Radar/subscriber','Remainder/mo'],rows.filter(r=>r.profile==='expected').flatMap(r=>a.conversions.map(c=>{const e=economics(r,c,a);return[e.mau,`${c*100}%`,e.subscribers,money(e.gross),money(e.marketplace),money(e.radarUsd),money(e.radarPerSubscriber),money(e.remaining)];})))+'\n');
  console.log(JSON.stringify({rows:rows.map(({profile,mau,costUsd,costAllowancesConsumedUsd,costPerMau,peakHops,retentionPressure,hopBudgetExceeded})=>({profile,mau,costUsd,costAllowancesConsumedUsd,costPerMau,peakHops,retentionPressure,hopBudgetExceeded})),simulations},null,2));
}
