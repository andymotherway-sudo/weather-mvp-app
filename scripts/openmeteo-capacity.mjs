import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {model as radar,defaults as radarDefaults} from './weatherpower-capacity.mjs';
export const defaults=JSON.parse(readFileSync(new URL('./openmeteo-capacity-assumptions.json',import.meta.url),'utf8'));
export const weight=({locations=1,variables=1,days=7,models=1,weights})=>locations*(weights?weights.reduce((a,b)=>a+b,0):Math.max(1,variables*models/10*Math.max(1,days/14)));
const excess=(value,included,rate)=>Math.max(0,value-included)/1e6*rate;
export function model(mau,profile,a=defaults,optimized=false){
 const p=a.profiles[profile],dau=mau*p.dauMau,sessions=dau*p.sessions;
 const categories=Object.fromEntries(Object.entries(a.categories).map(([name,definition])=>{
  const c=name==='astroGrid'?{...definition,locations:p.gridLocations,http:Math.ceil(p.gridLocations/16)}:definition;
  const views=sessions*p.rates[name],worker=views*(1-p.deviceHit),misses=worker*(1-p.edgeHit)*(optimized ? 1-(name==='extremes'?a.optimization.extremesAdditionalReuse:name==='astroGrid'?a.optimization.astroGridAdditionalReuse:0) : 1);
  return [name,{views,worker,upstreamHttp:misses*c.http,weightedDaily:misses*weight(c),locationEvaluations:misses*c.locations}];
 }));
 const sum=field=>Object.values(categories).reduce((n,c)=>n+c[field],0);
 const daily=sum('weightedDaily'),monthly=daily*a.days,worker=sum('worker')*a.days;
 const r=radar(mau,p.radarProfile),prices=radarDefaults.price;
 // Add OM to the same account pools; subtract already-priced radar request/CPU overages.
 const combinedCf=r.costUsd-excess(r.workerPerDay*radarDefaults.days,prices.workerIncluded,prices.workerPerMillion)-excess(r.workerCpuMsMonth,prices.cpuMsIncluded,prices.cpuPerMillionMs)
  +excess(r.workerPerDay*radarDefaults.days+worker,prices.workerIncluded,prices.workerPerMillion)+excess(r.workerCpuMsMonth+worker*a.workerCpuMs,prices.cpuMsIncluded,prices.cpuPerMillionMs);
 const burstHttp=sum('upstreamHttp')*a.burstFraction/a.burstSeconds;
 const quotaSupported=monthly<=a.quota,burstSupported=burstHttp*a.providerLatencySeconds<=a.providerConcurrency;
 const capacity=Math.floor(a.quota/(monthly/mau));
 return {profile,optimized,mau,dau,sessionsPerDay:sessions,workerMonth:worker,upstreamHttpDaily:sum('upstreamHttp'),weightedDaily:daily,weightedMonthly:monthly,quotaPercent:monthly/a.quota*100,quotaSupported,burstHttp,burstSupported,
  uniqueForecastLocationsAssumed:Math.ceil(dau*3),assumedLocationEvaluationsDaily:sum('locationEvaluations'),deviceHit:p.deviceHit,edgeHit:p.edgeHit,quotaMauCeiling:capacity,
  firstUpgradeTier:a.mau.find(n=>n>capacity)??null,openMeteoUsd:quotaSupported?a.openMeteoUsd:null,combinedCloudflareUsd:combinedCf,
  knownTotalUsd:a.openMeteoUsd!==null&&quotaSupported?combinedCf+a.openMeteoUsd:null,
  knownCostPerMau:a.openMeteoUsd!==null&&quotaSupported?(combinedCf+a.openMeteoUsd)/mau:null,
  radarSupported:!r.hopBudgetExceeded&&!r.concurrencyBudgetExceeded&&!r.doSoftLimitExceeded,
  supported:quotaSupported&&burstSupported&&!r.hopBudgetExceeded&&!r.concurrencyBudgetExceeded&&!r.doSoftLimitExceeded,categories};
}
export function economics(row,conversion,a=defaults){
 const subscribers=row.mau*conversion,gross=subscribers*a.subscriptionUsd,store=gross*a.storeFraction;
 return {profile:row.profile,mau:row.mau,conversion,subscribers,gross,marketplaceDeduction:store,cloudflareUsd:row.combinedCloudflareUsd,openMeteoUsd:row.openMeteoUsd,
  infrastructureKnownUsd:row.knownTotalUsd,remainingKnownRevenue:row.knownTotalUsd===null?null:gross-store-row.knownTotalUsd,
  cfOnlyRemaining:gross-store-row.combinedCloudflareUsd,infrastructurePerSubscriber:row.knownTotalUsd===null?null:row.knownTotalUsd/subscribers,
  breakEvenSubscribers:row.knownTotalUsd===null?null:Math.ceil(row.knownTotalUsd/(a.subscriptionUsd*(1-a.storeFraction))),
  cfOnlyBreakEven:Math.ceil(row.combinedCloudflareUsd/(a.subscriptionUsd*(1-a.storeFraction))),supported:row.supported,
  caveat:'Other providers, taxes, refunds, operations and upgrade prices unverified; remainder is not business profit. Overload rows are hypothetical offered demand.'};
}
const csv=rows=>[Object.keys(rows[0]).join(','),...rows.map(r=>Object.values(r).map(v=>JSON.stringify(v??'unknown')).join(','))].join('\n')+'\n';
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const a=process.argv[3]?JSON.parse(readFileSync(process.argv[3],'utf8')):defaults,out=process.argv[2]??'docs/data/openmeteo-capacity';mkdirSync(out,{recursive:true});
 const rows=Object.keys(a.profiles).flatMap(p=>a.mau.map(n=>model(n,p,a)));
 const comparison=Object.keys(a.profiles).flatMap(p=>a.mau.map(n=>{const before=model(n,p,a),after=model(n,p,a,true);return {profile:p,mau:n,before:before.weightedMonthly,after:after.weightedMonthly,quotaPercent:after.quotaPercent,quotaMauCeiling:after.quotaMauCeiling,categories:Object.fromEntries(Object.keys(before.categories).map(k=>[k,{before:before.categories[k].weightedDaily*a.days,after:after.categories[k].weightedDaily*a.days}]))};}));
 writeFileSync(path.join(out,'optimization-comparison.json'),JSON.stringify(comparison,null,2)+'\n');
 writeFileSync(path.join(out,'optimization-comparison.csv'),csv(comparison.map(({categories,...r})=>r)));
 const optimizedThousand=a.conversions.map(c=>({...economics(model(1000/c,'expected',a,true),c,a),quotaPercent:model(1000/c,'expected',a,true).quotaPercent}));
 writeFileSync(path.join(out,'1000-subscribers-optimized.json'),JSON.stringify(optimizedThousand,null,2)+'\n');
 writeFileSync(path.join(out,'assumptions.json'),JSON.stringify(a,null,2)+'\n');
 writeFileSync(path.join(out,'capacity.json'),JSON.stringify(rows,null,2)+'\n');
 writeFileSync(path.join(out,'capacity.csv'),csv(rows.map(({categories,...r})=>({...r,...Object.fromEntries(Object.entries(categories).map(([name,c])=>[name+'WeightedMonth',c.weightedDaily*a.days]))}))));
 writeFileSync(path.join(out,'economics.csv'),csv(rows.flatMap(r=>a.conversions.map(c=>economics(r,c,a)))));
 const thousand=a.conversions.map(c=>({...economics(model(1000/c,'expected',a),c,a),quotaPercent:model(1000/c,'expected',a).quotaPercent}));
 writeFileSync(path.join(out,'1000-subscribers.json'),JSON.stringify(thousand,null,2)+'\n');
 const table=(headers,values)=>[headers,headers.map(()=>'---'),...values].map(r=>'| '+r.join(' | ')+' |').join('\n');
 const fmt=n=>Number(n).toLocaleString('en-US',{maximumFractionDigits:1});
 writeFileSync(path.join(out,'tables.md'),'# Open-Meteo calculated planning tables\n\nOwner-confirmed quota: 5 million weighted calls/month. Workloads, cache efficiency and capacity are assumptions, not measurements. Subscription price unknown.\n\n'+table(['MAU',...Object.keys(a.profiles).map(p=>p+' monthly weighted calls')],a.mau.map(n=>[fmt(n),...Object.keys(a.profiles).map(p=>{const r=model(n,p,a);return fmt(r.weightedMonthly)+' ('+fmt(r.quotaPercent)+'%)';})]))+'\n\n'+table(['1,000 subscribers: conversion','MAU','Cloudflare offered demand USD','OM quota %','Within modeled limits'],thousand.map(r=>[r.conversion*100+'%',fmt(r.mau),r.cloudflareUsd.toFixed(2),fmt(r.quotaPercent),r.supported?'Yes; untested':'No']))+'\n');
 console.log(JSON.stringify({capacity:Object.keys(a.profiles).map(p=>({profile:p,...(({quotaMauCeiling,firstUpgradeTier})=>({quotaMauCeiling,firstUpgradeTier}))(model(1000,p,a))})),thousand},null,2));
}
