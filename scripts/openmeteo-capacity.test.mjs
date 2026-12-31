import assert from 'node:assert/strict';
import test from 'node:test';
import {model,economics,weight,defaults} from './openmeteo-capacity.mjs';
import {model as radar} from './weatherpower-capacity.mjs';
test('commercial weighting sums locations and counts variables and long periods',()=>{
 assert.equal(weight({locations:64,variables:10,days:1}),64);
 assert.equal(weight({variables:15,days:7}),1.5);
 assert.equal(weight({variables:5,days:28}),1);
 assert.equal(weight({variables:10,days:28}),2);
 assert.equal(weight({weights:[1.5,1]}),2.5);
});
test('combined economics charges shared Cloudflare minimum and allowances once',()=>{
 const a=structuredClone(defaults);for(const p of Object.values(a.profiles))for(const key of Object.keys(p.rates))p.rates[key]=0;
 assert.equal(model(1000,'expected',a).combinedCloudflareUsd,radar(1000,'expected').costUsd);
 assert.equal(model(1000,'expected').combinedCloudflareUsd,5);
});
test('unknown price stays unknown and quota overload is explicit',()=>{
 const row=model(100000,'heavy'),e=economics(row,.02);
 assert.equal(row.quotaSupported,false);assert.equal(row.supported,false);assert.equal(e.infrastructureKnownUsd,null);assert.equal(e.remainingKnownRevenue,null);
 const unknown=model(1000,'expected',{...defaults,openMeteoUsd:null});assert.equal(unknown.knownTotalUsd,null);
 const a={...defaults,openMeteoUsd:99};const priced=model(1000,'expected',a);assert.equal(priced.knownTotalUsd,104);
 assert.equal(economics(priced,.1,a).breakEvenSubscribers,21);
});
test('capacity separates paying subscribers from MAU and preserves all requested tiers',()=>{
 assert.equal(defaults.quota,5000000);assert(defaults.mau.includes(20000));
 for(const c of defaults.conversions){const e=economics(model(1000/c,'expected'),c);assert.equal(e.subscribers,1000);assert.equal(e.gross,5990);assert.equal(e.marketplaceDeduction,898.5);}
 assert(model(1000,'heavy').quotaMauCeiling<model(1000,'expected').quotaMauCeiling);
});
