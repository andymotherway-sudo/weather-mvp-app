import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function providerScales() {
  const source = fs.readFileSync(new URL('../app/lib/maps/radar/weatherPowerScales.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, { exports });
  return exports.getWeatherPowerScale;
}

test('provider scales retain product-specific units and nonuniform thresholds', () => {
  const getScale = providerScales();
  for (const [id, units, first, last] of [
    ['MergedReflectivityQCComposite', 'dBZ', 5, 75],
    ['ReflectivityAtLowestAltitude', 'dBZ', 5, 75],
    ['EchoTop_18', 'kft', 5, 65],
    ['PrecipRate', 'in/hr', 0.01, 6],
    ['MESH_Max_30min', 'in', 0.25, 4],
  ]) {
    const scale = getScale(id);
    assert.equal(scale.units, units);
    assert.equal(scale.stops[0][0], first);
    assert.equal(scale.stops.at(-1)[0], last);
    assert.ok(scale.stops.every(([value, color], i) => /^#[0-9a-f]{6}$/i.test(color) && (!i || value > scale.stops[i - 1][0])));
  }
  assert.equal(getScale('PrecipRate').stops.find(([v]) => v === 0.5)[1], '#0f8a3c');
  assert.equal(getScale('EchoTop_18').stops.find(([v]) => v === 50)[1], '#d40000');
  assert.match(getScale('EchoTop_18').detail, /18 dBZ.*mean sea level/);
  assert.match(getScale('MESH_Max_30min').detail, /30 minutes ending at frame time/);
  assert.match(getScale('MESH_Max_30min').detail, /Not a ground report/);
  assert.equal(getScale('MESH_Max_30min').stops.find(([v]) => v === 1)[1], '#ffe14a');
  assert.equal(getScale('N0B'), null);
  assert.equal(getScale('rainviewer'), null);
});

test('provider legend positions colors by numeric value rather than equal bins', () => {
  const source = fs.readFileSync(new URL('../components/maps/WeatherPowerLegend.tsx', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React } }).outputText;
  const exports = {};
  const react = { createElement: (type, props, ...children) => ({ type, props, children }) };
  vm.runInNewContext(compiled, { exports, require: (name) => name === 'react' ? { default: react } : name === 'expo-linear-gradient' ? { LinearGradient: 'gradient' } : { View: 'view', Text: 'text' } });
  const scale = providerScales()('PrecipRate');
  const rendered = exports.WeatherPowerLegend({ scale });
  const gradient = rendered.children.find(child => child?.type === 'gradient');
  assert.equal(gradient.props.locations[0], 0);
  assert.equal(gradient.props.locations.at(-1), 1);
  assert.equal(gradient.props.locations[1], (0.05 - 0.01) / (6 - 0.01));
  assert.equal(gradient.props.colors[1], '#4fb3ff');
  assert.match(rendered.props.accessibilityLabel, /Data: WeatherPower/);
});

function client(fetch, globals = {}) {
  const source = fs.readFileSync(new URL('../app/lib/maps/radar/providers/mrms.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const exports = {};
  const rainfall = {};
  const rainfallSource = fs.readFileSync(new URL('../app/lib/maps/radar/rainfallProducts.ts', import.meta.url), 'utf8');
  vm.runInNewContext(ts.transpileModule(rainfallSource, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: rainfall });
  vm.runInNewContext(compiled, { exports, require: (name) => name.includes('rainfallProducts') ? rainfall : ({ API_BASE: 'https://worker.test' }), fetch, URL, URLSearchParams, Date, AbortController, setTimeout, clearTimeout, ...globals });
  return exports.fetchMrmsFrames;
}

test('accumulation windows preserve sparse delayed hourly analyses and isolate caches', async () => {
  const calls = [];
  const newest = Date.now() - 120 * 60_000;
  const fetchFrames = client(async url => {
    calls.push(new URL(url));
    return { ok: true, text: async () => JSON.stringify({ ok: true, source: 'weatherpower', frames: [
      { frame: 'hour-1', validTime: new Date(newest - 60 * 60_000).toISOString() },
      { frame: 'hour-2', validTime: new Date(newest).toISOString() },
    ] }) };
  });
  for (const window of ['01', '03', '06', '12', '24', '48', '72']) {
    const product = `MultiSensor_QPE_${window}H_Pass2`;
    const frames = await fetchFrames({ product, minutes: 60 });
    assert.equal(frames.length, 2);
    assert.equal(frames.at(-1).iso, new Date(newest).toISOString());
    assert.match(frames[0].template, new RegExp(product));
    await fetchFrames({ product, minutes: 180 });
    const scale = providerScales()(product);
    assert.equal(scale.units, 'in');
    assert.match(scale.detail, /Delayed hourly.*liquid-equivalent/);
  }
  assert.equal(calls.length, 7);
  assert.ok(calls.every(url => url.searchParams.get('minutes') === '180'));
  assert.equal(providerScales()('MultiSensor_QPE_05H_Pass2'), null);
  const stale = client(async () => ({ ok: true, text: async () => JSON.stringify({ ok: true, frames: [{ frame: 'old', validTime: new Date(Date.now() - 181 * 60_000).toISOString() }] }) }));
  await assert.rejects(stale({ product: 'MultiSensor_QPE_24H_Pass2' }), /stale/);
});

test('history cache separates durations and products, preserves times, and caps frames', async () => {
  const calls = [];
  const newest = Date.now();
  const fetchFrames = client(async (url) => {
    calls.push(new URL(url));
    return { ok: true, text: async () => JSON.stringify({ ok: true, source: 'weatherpower', attribution: 'Data: WeatherPower', maxFrameAgeMinutes: 180,
      frames: Array.from({ length: 60 }, (_, i) => ({ frame: `scan-${i}`, validTime: new Date(newest - i * 60_000).toISOString(), maxZoom: 14 })) }) };
  });
  const frames = await fetchFrames({ product: 'PrecipRate', minutes: 180 });
  assert.equal(frames.length, 45);
  assert.equal(frames.at(-1).iso, new Date(newest).toISOString());
  assert.equal(frames[0].attribution, 'Data: WeatherPower');
  assert.match(frames[0].template, /\{z\}\/\{x\}\/\{y\}/);
  await fetchFrames({ product: 'PrecipRate', minutes: 180 });
  assert.equal(calls.length, 1);
  await fetchFrames({ product: 'PrecipRate', minutes: 60 });
  await fetchFrames({ product: 'EchoTop_18', minutes: 60 });
  await fetchFrames({ product: 'PrecipRate', minutes: 180 });
  assert.equal(calls.length, 3);
  assert.equal(calls[0].searchParams.get('minutes'), '180');
  assert.equal(calls[1].searchParams.get('minutes'), '60');
});

test('stale and failed MRMS responses remain errors for provider fallback', async () => {
  const stale = client(async () => ({ ok: true, text: async () => JSON.stringify({ ok: true, frames: [{ validTime: '2000-01-01T00:00:00Z', frame: 'old' }] }) }));
  await assert.rejects(stale(), /stale/);
  const failed = client(async () => ({ ok: false, status: 503, text: async () => '' }));
  await assert.rejects(failed(), /503/);
});

test('native export receives source attribution captured for the selected frames', async () => {
  const calls = [];
  const source = fs.readFileSync(new URL('../app/lib/maps/videoExport.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, { exports, Date, Math, require: (name) => name === 'react-native'
    ? { Platform: { OS: 'android' }, NativeModules: { OmniwxVideoExport: { exportAnimation: async (options) => { calls.push(options); return { uri: 'test.mp4' }; } } } }
    : {} });
  const options = { frames: [{ label: '12:00', urls: ['https://worker.test/frame1'] }, { label: '12:04', urls: ['https://worker.test/frame2'] }], title: 'OMNIwx', subtitle: 'Seattle', productLabel: 'Composite reflectivity' };
  await exports.exportAnimationVideo({ ...options, attribution: 'Data: WeatherPower' });
  await exports.exportAnimationVideo(options);
  assert.equal(calls[0].attribution, 'Data: WeatherPower');
  assert.equal(calls[0].productLabel, 'Composite reflectivity');
  assert.equal(calls[1].attribution, '');
});

test('concurrent history loads coalesce and failures allow a retry', async () => {
  let calls = 0, release;
  const fetchFrames = client(async () => {
    calls++;
    await new Promise(resolve => { release = resolve; });
    return { ok: calls !== 1, status: 503, text: async () => JSON.stringify({ ok: true, frames: [{ frame: 'now', validTime: new Date().toISOString() }] }) };
  });
  const first = fetchFrames({ product: 'EchoTop_18' });
  const second = fetchFrames({ product: 'EchoTop_18' });
  assert.equal(calls, 1);
  release();
  const failures = await Promise.allSettled([first, second]);
  assert.ok(failures.every(result => result.status === 'rejected'));
  const retry = fetchFrames({ product: 'EchoTop_18' });
  assert.equal(calls, 2);
  release();
  assert.equal((await retry).length, 1);
});

test('timeline deadline aborts a stalled body and clears its timer', async () => {
  let expire, cleared = false, signal;
  const fetchFrames = client(async (_url, options) => {
    signal = options.signal;
    return { ok: true, text: () => new Promise((_resolve, reject) => { if (signal.aborted) reject(new Error('aborted')); else signal.addEventListener('abort', () => reject(new Error('aborted'))); }) };
  }, { setTimeout: (fn, delay) => { assert.equal(delay, 20_000); expire = fn; return 1; }, clearTimeout: () => { cleared = true; } });
  const request = fetchFrames();
  await Promise.resolve();
  expire();
  await assert.rejects(request, /aborted/);
  assert.equal(signal.aborted, true);
  assert.equal(cleared, true);
});

test('history cache expires, rechecks freshness, and evicts beyond twelve entries', async () => {
  let now = Date.now(), calls = 0;
  const scan = now;
  class Clock extends Date { static now() { return now; } }
  const fetchFrames = client(async () => {
    calls++;
    return { ok: true, text: async () => JSON.stringify({ ok: true, frames: [{ frame: 'scan', validTime: new Date(scan).toISOString() }] }) };
  }, { Date: Clock });
  await fetchFrames({ product: 'EchoTop_18' });
  now += 60_001;
  await fetchFrames({ product: 'EchoTop_18' });
  assert.equal(calls, 2);
  for (let i = 0; i < 12; i++) await fetchFrames({ product: `test-${i}` });
  await fetchFrames({ product: 'EchoTop_18' });
  assert.equal(calls, 15);
  await fetchFrames({ product: 'PrecipRate', staleAfterMs: 300_000, ttlMs: 600_000 });
  now = scan + 300_001;
  await assert.rejects(fetchFrames({ product: 'PrecipRate', staleAfterMs: 300_000, ttlMs: 600_000 }), /stale/);
});
