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

function client(fetch) {
  const source = fs.readFileSync(new URL('../app/lib/maps/radar/providers/mrms.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, { exports, require: () => ({ API_BASE: 'https://worker.test' }), fetch, URL, URLSearchParams, Date });
  return exports.fetchMrmsFrames;
}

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
