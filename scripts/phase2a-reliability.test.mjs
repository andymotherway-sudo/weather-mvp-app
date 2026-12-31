import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { loadTs, extractFunction } from './helpers/load-ts.mjs';

const { fetchWithTimeout } = loadTs('app/lib/net/fetchWithTimeout.ts');
const { astroForecastIsCurrent } = loadTs('app/lib/astro/freshness.ts');

test('already aborted caller cancels even without AbortSignal.any', async () => {
  const original = globalThis.fetch; const any = AbortSignal.any;
  AbortSignal.any = undefined;
  globalThis.fetch = async (_, { signal }) => { assert.equal(signal.aborted, true); throw new Error('aborted'); };
  const caller = new AbortController(); caller.abort();
  try { await assert.rejects(fetchWithTimeout('https://fixture.invalid', 1000, { signal: caller.signal }), /aborted/); }
  finally { globalThis.fetch = original; AbortSignal.any = any; }
});

test('timeout cancels transport and does not abort the caller controller', async () => {
  const original = globalThis.fetch; const caller = new AbortController();
  globalThis.fetch = async (_, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('timed out')), { once: true }));
  try { await assert.rejects(fetchWithTimeout('https://fixture.invalid', 5, { signal: caller.signal }), /timed out/); assert.equal(caller.signal.aborted, false); }
  finally { globalThis.fetch = original; }
});

test('success removes caller abort listener and preserves response', async () => {
  const original = globalThis.fetch; const caller = new AbortController(); let removes = 0;
  const remove = caller.signal.removeEventListener.bind(caller.signal);
  caller.signal.removeEventListener = (...args) => { removes++; return remove(...args); };
  globalThis.fetch = async () => new Response('ok');
  try { assert.equal(await (await fetchWithTimeout('https://fixture.invalid', 1000, { signal: caller.signal })).text(), 'ok'); assert.equal(removes, 1); }
  finally { globalThis.fetch = original; }
});

test('astronomy source age rejects expired, undated and future data independent of device zone', () => {
  const now = Date.parse('2026-12-30T18:00Z');
  assert.equal(astroForecastIsCurrent('2026-12-30T11:00-07:00', now), true);
  assert.equal(astroForecastIsCurrent('2026-12-30T16:30Z', now), true);
  for (const time of [null, '', 'invalid', '2026-12-30T16:29Z', '2026-12-30T18:06Z']) assert.equal(astroForecastIsCurrent(time, now), false);
});

test('cached locations preserve legitimate zero but reject null, invalid and out-of-bounds coordinates', async () => {
  const finiteNumber = loadTs('shared/scientificValues.ts').finiteNumber;
  let payload;
  const read = extractFunction('app/lib/locations/useLocations.tsx', 'loadLastCoords', {
    finiteNumber, LAST_COORDS_KEY: 'fixture', safeJsonParse: JSON.parse, AsyncStorage: { getItem: async () => JSON.stringify(payload) },
  });
  payload = { lat: 0, lon: 0 }; assert.deepEqual(await read(), payload);
  for (const lat of [null, '', false, 91, 'invalid']) { payload = { lat, lon: 0 }; assert.equal(await read(), null); }
});

test('late GPS cannot replace a searched place and concurrent refreshes share one request', async () => {
  const actions = []; const refs = []; let resolvePosition; let gpsCalls = 0;
  const noop = () => {};
  const useLocations = extractFunction('app/lib/locations/useLocations.tsx', 'useLocationsImpl', {
    useReducer: () => [{ favorites: [], active: { kind: 'current' }, currentCoords: null, hydrated: false }, action => actions.push(action)],
    reducer: noop, initialState: {}, useRef: value => { const r = { current: value }; refs.push(r); return r; },
    useEffect: noop, useCallback: fn => fn, useMemo: fn => fn(), saveLastCoords: noop, saveFavorites: noop,
    Location: { requestForegroundPermissionsAsync: async () => ({ status: 'granted' }),
      getCurrentPositionAsync: () => { gpsCalls++; return new Promise(resolve => { resolvePosition = resolve; }); }, reverseGeocodeAsync: async () => [] },
    formatCurrentLocationLabel: () => 'GPS',
  });
  const api = useLocations(); const first = api.refreshCurrentLocation(); const second = api.refreshCurrentLocation();
  assert.equal(first, second); await new Promise(resolve => setImmediate(resolve)); assert.equal(gpsCalls, 1);
  api.setCurrentLocation('Seattle', 47, -122);
  resolvePosition({ coords: { latitude: 33, longitude: -112 } });
  assert.equal(await first, null);
  assert.equal(actions.filter(a => a.type === 'SET_CURRENT').length, 1);
  assert.equal(actions.find(a => a.type === 'SET_CURRENT').source, 'search');
});

test('denied GPS permission does not request position or fabricate a new location', async () => {
  const noop = () => {};
  const hook = extractFunction('app/lib/locations/useLocations.tsx', 'useLocationsImpl', {
    useReducer: () => [{ favorites: [], active: { kind: 'current' }, hydrated: false }, () => assert.fail('No location dispatch expected')],
    reducer: noop, initialState: {}, useRef: value => ({ current: value }), useEffect: noop, useCallback: fn => fn, useMemo: fn => fn(),
    Location: { requestForegroundPermissionsAsync: async () => ({ status: 'denied' }), getCurrentPositionAsync: () => assert.fail('GPS forbidden') },
  });
  assert.equal(await hook().refreshCurrentLocation(), null);
});

test('app negotiates missing grid cells and native widgets expire source-aged cache', () => {
  assert.match(fs.readFileSync('app/(tabs)/astro-map.tsx', 'utf8'), /\?integrity=1&west=/);
  assert.match(fs.readFileSync('app/lib/astro/skyScoreCache.ts', 'utf8'), /savedAt: Date.parse\(forecast.generatedAt\)/);
  assert.match(fs.readFileSync('android/app/src/main/java/com/anonymous/weatherapp/widget/OmniwxWidgetData.kt', 'utf8'), /90L \* 60L \* 1000L/);
});

test('actual astronomy fetch rejects an expired Worker response before scoring', async () => {
  let forwarded;
  const fetchForecast = extractFunction('app/lib/astro/locationAstro.ts', 'fetchLocationAstroForecast', {
    API_BASE: 'https://fixture.invalid', astroForecastIsCurrent, errorToMessage: String,
    fetchWithTimeout: async (_, timeout, options) => { forwarded = { timeout, options }; return { ok: true, json: async () => ({ ok: true, fetchedAt: '2020-01-01T00:00Z' }) }; },
  });
  const controller = new AbortController();
  await assert.rejects(fetchForecast({ lat: 33, lon: -112, signal: controller.signal }), /stale/);
  assert.equal(forwarded.timeout, 15000); assert.equal(forwarded.options.signal, controller.signal);
});

test('Astro Map evicts expired or legacy grids and preserves fresh nullable cells', () => {
  const cache = new Map();
  const read = extractFunction('app/(tabs)/astro-map.tsx', 'readSkyGridCache', { SKY_GRID_MEMORY_CACHE: cache, astroForecastIsCurrent });
  const current = { integrityVersion: 1, fetchedAt: new Date().toISOString(), scores: [null, 0, 1] };
  cache.set('current', current); assert.equal(read('current'), current);
  for (const grid of [{ ...current, fetchedAt: '2020-01-01T00:00Z' }, { ...current, integrityVersion: undefined }]) {
    cache.set('old', grid); assert.equal(read('old'), undefined); assert.equal(cache.has('old'), false);
  }
});
