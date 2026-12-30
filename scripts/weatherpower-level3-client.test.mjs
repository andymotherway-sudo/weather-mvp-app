import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const now = Date.now();
function scan(site = 'ATX', product = 'N0B', age = 0) {
  const validTime = new Date(Math.floor((now - age * 60_000) / 1000) * 1000).toISOString();
  return { site, product, validTime, frame: `${site}_${product}_${validTime.slice(0, 19).replace(/[-T:]/g, '_')}`, maxZoom: 16 };
}
function body(site = 'ATX', product = 'N0B', frames = [scan(site, product)]) {
  return { ok: true, source: 'weatherpower', site, product, units: product === 'N0G' ? 'kt' : product === 'N0C' ? '' : product === 'N0X' ? 'dB' : 'dBZ', frames };
}
function load(fetch) {
  const source = fs.readFileSync('app/lib/maps/radar/providers/level3.ts', 'utf8');
  const exports = {};
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText,
    { exports, require: () => ({ API_BASE: 'https://worker.test' }), fetch, URL, URLSearchParams, Date, AbortController, setTimeout, clearTimeout });
  return exports;
}
const response = data => ({ ok: true, text: async () => JSON.stringify(data) });
test('single-site velocity maps to N0G, preserves exact scan keys and isolates site/product/history caches', async () => {
  const calls = [];
  const client = load(async url => {
    const u = new URL(url); calls.push(u);
    return response(body(u.searchParams.get('site'), u.searchParams.get('product')));
  });
  for (const site of ['KATX', 'IWA']) for (const product of ['N0B', 'N0U', 'N0C', 'N0X']) for (const minutes of [60, 120, 180]) {
    const args = { site, product, minutes };
    const frames = await client.fetchLevel3Frames(args);
    await client.fetchLevel3Frames(args);
    assert.equal(frames.length, 1);
    assert.equal(frames[0].maxZ, 16);
    assert.equal(frames[0].historyMinutes, minutes);
    const tile = new URL(frames[0].template);
    assert.match(tile.pathname, /weatherpower\/level3\/tiles/);
    assert.equal(tile.searchParams.get('product'), product === 'N0U' ? 'N0G' : product);
    assert.equal(tile.searchParams.get('site'), site.replace(/^K/, ''));
  }
  assert.equal(calls.length, 24);
  assert.equal(client.supportsLevel3Product('N0S'), false);
  await assert.rejects(client.fetchLevel3Frames({ site: 'ATX', product: 'N0S' }), /unavailable/);
});
test('rejects mismatched source, site, product and units, without caching failures', async () => {
  for (const patch of [{source:'owned'}, {site:'IWA'}, {product:'N0G'}, {units:'m/s'}]) {
    let count = 0;
    const client = load(async () => response(++count === 1 ? {...body(), ...patch} : body()));
    await assert.rejects(client.fetchLevel3Frames({site:'ATX',product:'N0B'}), /identity/);
    assert.equal((await client.fetchLevel3Frames({site:'ATX',product:'N0B'})).length, 1);
  }
});
test('drops cross-product, wrong-key, duplicate and future scans; caps native history at sixty', async () => {
  const valid = Array.from({length:70}, (_,i) => scan('ATX','N0B', i));
  const client = load(async () => response(body('ATX','N0B', [...valid.reverse(), scan('ATX','N0G'), {...scan(), frame:'latest'}, scan(), scan('ATX','N0B',-10)])));
  const frames = await client.fetchLevel3Frames({site:'ATX',product:'N0B',minutes:180});
  assert.equal(frames.length, 60);
  assert.equal(frames.at(-1).iso, scan().validTime);
  assert.ok(frames.every((frame,i) => !i || frame.iso > frames[i-1].iso));
});
test('rejects stale scans and invalid immutable identities', async () => {
  for (const frames of [[scan('ATX','N0B',31)], [{...scan(),frame:'IWA_N0B_2026_12_30_13_52_59'}], []]) {
    await assert.rejects(load(async () => response(body('ATX','N0B',frames))).fetchLevel3Frames({site:'ATX',product:'N0B'}), /unavailable or stale/);
  }
});
test('concurrent identical requests coalesce and errors never echo upstream content', async () => {
  let calls=0;
  const client = load(async () => { calls++; await new Promise(r=>setTimeout(r,10)); return response(body()); });
  await Promise.all(Array.from({length:4},()=>client.fetchLevel3Frames({site:'ATX',product:'N0B'})));
  assert.equal(calls,1);
  const failing = load(async()=>({ok:false,status:503,text:async()=> 'private upstream details'}));
  await assert.rejects(failing.fetchLevel3Frames({site:'ATX',product:'N0B'}), e => e.message === 'WeatherPower timeline unavailable (503)');
});
test('single-site scale is provider knots with signed radial direction, separate from national scales', () => {
  const exports={};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('app/lib/maps/radar/weatherPowerScales.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports});
  const velocity=exports.getWeatherPowerLevel3Scale('N0G');
  assert.equal(velocity.units,'kt'); assert.equal(velocity.stops[0][0],-120); assert.equal(velocity.stops.at(-1)[0],120);
  assert.equal(velocity.stops.find(([v])=>v===0)[1],'#666666');
  assert.match(velocity.detail,/Negative: toward radar.*Positive: away/);
  assert.match(velocity.detail,/not surface wind or storm-relative/);
  assert.equal(exports.getWeatherPowerLevel3Scale('N0B').units,'dBZ');
  assert.equal(exports.getWeatherPowerLevel3Scale('N0S'),null);
});

test('IEM base and storm-relative velocity requests cannot substitute each other', async () => {
  const requests = [];
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('app/lib/maps/radarIem.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText, {
    exports, require: name => name.includes('nexradSites') ? {NEXRAD_SITES:[]} : {API_BASE:'https://worker.test'},
    URL, URLSearchParams, Date, AbortController, setTimeout, clearTimeout,
    fetch: async url => {requests.push(new URL(url).searchParams.get('product'));return {ok:true,json:async()=>({tsList:[]})};},
  });
  for(const product of ['N0U','N0S']) {
    const result=await exports.resolveIemFrames({lat:47,lon:-122,opts:{zoom:8,product,mosaicMaxZoom:9,ridgeMinZoom:2,maxFrames:24,lookbackMinutes:60,maxLocalDistanceKm:5000,allowMosaicFallback:false,force:'ridge',forceRadarId3:'ATX'}});
    assert.ok(result.frames.every(frame=>frame.label.includes(` ${product} `)));
  }
  assert.deepEqual(requests,['N0U','N0S']);
});

test('dual-pol units and frame identities cannot be relabeled across quantities', async () => {
  for (const product of ['N0C','N0X']) {
    const client=load(async()=>response({...body('ATX',product), units: product==='N0C'?'%':'dBZ'}));
    await assert.rejects(client.fetchLevel3Frames({site:'ATX',product}),/identity/);
    const wrong=load(async()=>response(body('ATX',product,[scan('ATX',product==='N0C'?'N0X':'N0C')])));
    await assert.rejects(wrong.fetchLevel3Frames({site:'ATX',product}),/unavailable or stale/);
  }
});
test('dual-pol legends preserve the provider ratio and dB scales without confidence or rainfall labels', () => {
  const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync('app/lib/maps/radar/weatherPowerScales.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports});
  const cc=exports.getWeatherPowerLevel3Scale('N0C'),zdr=exports.getWeatherPowerLevel3Scale('N0X');
  assert.equal(cc.units,'unitless');assert.equal(cc.stops[0][0],0.2);assert.equal(cc.stops.at(-1)[0],1.05);
  assert.equal(cc.stops.find(([n])=>n===0.9)[1],'#ff9a1f');assert.match(cc.detail,/not a confidence percentage/);
  assert.equal(zdr.units,'dB');assert.equal(zdr.stops[0][0],-4);assert.equal(zdr.stops.at(-1)[0],8);
  assert.equal(zdr.stops.find(([n])=>n===0)[1],'#a0a0a0');assert.match(zdr.detail,/not rainfall intensity/);
});
