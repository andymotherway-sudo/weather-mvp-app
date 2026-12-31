import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { loadTs, extractFunction } from './helpers/load-ts.mjs';

const numbers = loadTs('shared/scientificValues.ts');
const sky = loadTs('app/lib/astro/skyScore.ts');
const aurora = loadTs('app/lib/aurora/assessment.ts');
const marine = loadTs('app/lib/nautical/conditionSignal.ts');
const nws = loadTs('app/lib/nws/locationForecastState.ts');
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const input = { lat: 33, lon: -112, cloudTotal: 100, cloudLow: 0, cloudMid: 0, cloudHigh: 0,
  visibilityM: 20000, windMps: 2, gustMps: 3, humidityPct: 40, elevationM: 0, aerosolIndex: 0, bortleClass: 3, precipitationMm: 0 };

test('explicit score domains preserve 1/100, fractions and domain boundaries', () => {
  for (const n of [0, 1, 0.25, 50, 100]) assert.equal(numbers.score100(n), n);
  assert.equal(numbers.fractionToScore(numbers.fraction01(0.25)), 25);
  assert.equal(numbers.fractionToScore(numbers.fraction01(1)), 100);
  for (const v of [null, undefined, NaN, Infinity, '', ' ', [], {}, true, -1, 101]) assert.equal(numbers.score100(v), null);
  assert.equal(numbers.fraction01(2), null);
  const preview = extractFunction('app/(tabs)/index.tsx', 'normalizePreviewScore', { score100: numbers.score100 });
  assert.equal(preview(1), 1); assert.equal(preview(0.5), 0.5); assert.equal(preview(null), null);
});

test('numeric parsing distinguishes invalid, missing and measured zero', () => {
  assert.deepEqual(numbers.numericValue(null), { status: 'missing', value: null });
  assert.deepEqual(numbers.numericValue(''), { status: 'invalid', value: null });
  for (const v of [0, '0']) assert.deepEqual(numbers.numericValue(v), { status: 'valid', value: 0 });
  for (const v of [false, [], {}, 'bad', Infinity]) assert.equal(numbers.numericValue(v).status, 'invalid');
});

test('NWS observation wind follows declared units; missing or unsupported units are not calm', () => {
  assert.ok(Math.abs(numbers.nwsWindMps({ value: 9.252, unitCode: 'wmoUnit:km_h-1' }) - 2.57) < 1e-10);
  assert.equal(numbers.nwsWindMps({ value: 0, unitCode: 'wmoUnit:km_h-1' }), 0);
  assert.equal(numbers.nwsWindMps({ value: 10, unitCode: 'wmoUnit:m_s-1' }), 10);
  assert.equal(numbers.nwsWindMps({ value: null, unitCode: 'wmoUnit:km_h-1' }), null);
  assert.equal(numbers.nwsWindMps({ value: 10, unitCode: 'unknown' }), null);
  assert.equal(numbers.nwsWindMps({ value: 10 }), null);
  const mph = extractFunction('omniwx-api/src/index.ts', 'msToMph');
  assert.ok(Math.abs(mph(numbers.nwsWindMps({ value: 9.252, unitCode: 'wmoUnit:km_h-1' })) - 5.749926) < .001);
  assert.equal(mph(null), null); assert.equal(mph(0), 0);
});

test('Phase 0 synthetic 7→73 probe now withholds missing-cloud recommendation', () => {
  const overcast = sky.computeSkyScorePoint({ input, darknessScore: 1, moonIsUp: false });
  const missing = sky.computeSkyScorePoint({ input: { ...input, cloudTotal: null, cloudLow: null, cloudMid: null, cloudHigh: null }, darknessScore: 1, moonIsUp: false });
  assert.equal(overcast.score, 7); assert.equal(missing.score, null);
  assert.equal(missing.quality.status, 'insufficient');
  assert.match(sky.skyScoreSummary({ score: missing.score, dataQuality: missing.quality }), /Score withheld/);
  console.log('Synthetic probe: baseline overcast=7, missing=73; corrected overcast=7, missing=null (precipitation explicitly known).');
});

test('each essential Sky Score input is required, invalid values cannot become clear or calm', () => {
  const clear = { ...input, cloudTotal: 0 };
  assert.ok(sky.computeSkyScorePoint({ input: clear, darknessScore: 1, moonIsUp: false }).score > 70);
  for (const key of ['visibilityM', 'windMps', 'gustMps', 'humidityPct', 'precipitationMm']) {
    for (const value of [null, NaN, -1]) assert.equal(sky.computeSkyScorePoint({ input: { ...clear, [key]: value } }).score, null, key);
  }
  assert.equal(sky.computeSkyScorePoint({ input: { ...clear, cloudTotal: null, cloudLow: null } }).score, null);
  assert.equal(sky.computeSkyScoreGrid({ inputs: [{ ...clear, windMps: null }] })[0].score, null);
  assert.equal(sky.selectSkyScoreCloudHour({ hours: [{ time: 'a', score: null }], peakScore: null }), null);
});

test('real grid parser preserves null/invalid/zero, converts units, rejects wrong hours', async () => {
  const response = { hourly: { time: ['2026-12-30T06:00'], cloud_cover: [null], wind_speed_10m: [null],
    wind_gusts_10m: [36], precipitation: [0], visibility: [''], relative_humidity_2m: [50] } };
  const module = loadTs('app/lib/astro/openMeteoAstro.ts', {
    '../net/apiBase': { apiUrl: x => x }, '../net/fetchWithTimeout': { fetchWithTimeout: async () => ({ ok: true, json: async () => response }) },
  });
  const args = { bounds: { north: 33, south: 33, east: -112, west: -112 }, hourIso: '2026-12-30T06:00Z', ttlMs: 0 };
  const [p] = await module.fetchAstroInputsGrid(args);
  assert.equal(p.cloudTotal, null); assert.equal(p.windMps, null); assert.equal(p.visibilityM, null);
  assert.equal(p.gustMps, 10); assert.equal(p.precipitationMm, 0);
  const [wrong] = await module.fetchAstroInputsGrid({ ...args, hourIso: '2026-12-31T06:00Z' });
  assert.equal(wrong.gustMps, null);
});

const land = 'app/(tabs)/index.tsx';
const tempPenalty = extractFunction(land, 'scoreTempBand');
const dayScore = extractFunction(land, 'scoreGenericDay', { safeNum: numbers.finiteNumber, scoreTempBand: tempPenalty, score100: numbers.score100, clamp, args: { visibilityMi: null } });
const hourScore = extractFunction(land, 'weatherHourScore', { safeNum: numbers.finiteNumber, scoreTempBand: tempPenalty, score100: numbers.score100, clamp });
const baseConfig = { idealMin: 45, idealMax: 68, hardMin: 24, hardMax: 92, popWeight: 22, windWeight: 14, gustWeight: 8 };
const day = { tempMaxF: 60, tempMinF: 55, precipProbMaxPct: 0, windMaxMph: 0, windGustMaxMph: 0,
  cloudCoverAvgPct: 30, uvIndexMax: 0, dewPointMaxF: 40, humidityMaxPct: 40, airQualityUsAqiMax: 0 };
test('activity scoring requires every participating factor and preserves favorable measured zeros', () => {
  assert.equal(dayScore(day, baseConfig), 100);
  for (const key of ['tempMaxF', 'precipProbMaxPct', 'windMaxMph', 'windGustMaxMph']) assert.equal(dayScore({ ...day, [key]: null }, baseConfig), null);
  assert.equal(dayScore({ ...day, uvIndexMax: null }, { ...baseConfig, uvWeight: 2.5 }), null);
  assert.equal(dayScore({ ...day, airQualityUsAqiMax: null }, { ...baseConfig, airQualityWeight: 3 }), null);
  assert.equal(dayScore({ ...day, cloudCoverAvgPct: null }, { ...baseConfig, cloudTarget: [20, 50] }), null);
  assert.equal(dayScore({ ...day, dewPointMaxF: null, humidityMaxPct: null }, { ...baseConfig, dryWindPenalty: true }), null);
  assert.equal(dayScore(day, { ...baseConfig, visibilityPenalty: true }), null);
});
test('hourly activity previews apply the same missing-input eligibility', () => {
  const h = { tempF: 60, precipProbPct: 0, windMph: 0, windGustMph: 0, uvIndex: 0, airQualityUsAqi: 0 };
  assert.equal(hourScore(h, baseConfig), 100);
  for (const key of ['tempF', 'precipProbPct', 'windMph', 'windGustMph']) assert.equal(hourScore({ ...h, [key]: null }, baseConfig), null);
  assert.equal(hourScore(h, { ...baseConfig, cloudTarget: [0, 20] }), null);
});

test('missing camping fire context cannot remove an adverse penalty', () => {
  const score = flags => extractFunction(land, 'withFirePenalty', { args: { fireContext: { fireWeather: flags } }, fireDangerValue: 2,
    score100: numbers.score100, clamp, campingFirePenalty: () => 24 });
  assert.equal(score({ redFlagWarning: true, fireWeatherWatch: false })(100), 76);
  assert.equal(score({ fireWeatherWatch: false })(100), null);
  assert.equal(score({ redFlagWarning: false, fireWeatherWatch: false })(null), null);
});
test('marine incomplete low exposure is unknown; valid zero and adverse observations are retained', () => {
  assert.equal(marine.getMarineConditionSignal({ waveM: null, windKts: 0 }).level, 'Unknown');
  assert.equal(marine.getMarineConditionSignal({ waveM: 0, windKts: 0 }).level, 'Low');
  assert.equal(marine.getMarineConditionSignal({ waveM: null, windKts: 40 }).level, 'Extreme');
  assert.equal(marine.getMarineConditionSignal({ waveM: -1, windKts: null }).level, 'Unknown');
});

test('NWS request gate rejects late requests including A→B→A and abort-insensitive completion', () => {
  const gate = nws.createForecastRequestGate(); const a = gate.begin(); const b = gate.begin(); const a2 = gate.begin();
  assert.equal(a(), false); assert.equal(b(), false); assert.equal(a2(), true); gate.cancel(); assert.equal(a2(), false);
  assert.equal(nws.forecastLocationKey(NaN, 0), null);
  assert.notEqual(nws.forecastLocationKey(33, -112), nws.forecastLocationKey(47, -122));
});
test('NWS freshness uses issued time and valid period, never fetch time alone', () => {
  const now = Date.parse('2026-12-30T18:00Z');
  const current = { updatedAt: '2026-12-30T17:00Z', periods: [{ endTime: '2026-12-30T20:00Z' }] };
  assert.equal(nws.forecastIsCurrent(current, now), true);
  assert.equal(nws.forecastIsCurrent({ ...current, updatedAt: null }, now), false);
  assert.equal(nws.forecastIsCurrent({ ...current, updatedAt: '2026-12-28T17:00Z' }, now), false);
  assert.equal(nws.forecastIsCurrent({ ...current, periods: [{ endTime: '2026-12-30T16:00Z' }] }, now), false);
});

test('actual NWS hook masks A immediately, survives failed B, late A and resume', async () => {
  const slots = []; let cursor = 0; let pendingEffects = []; let onResume;
  const requests = [];
  const react = {
    useState(initial) {
      const i = cursor++; if (!(i in slots)) slots[i] = initial;
      return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }];
    },
    useRef(initial) { const i = cursor++; return slots[i] ??= { current: initial }; },
    useEffect(effect, deps) {
      const i = cursor++; const prior = slots[i];
      if (!prior || deps.some((v, j) => v !== prior.deps[j])) {
        pendingEffects.push(() => { prior?.cleanup?.(); slots[i] = { deps, cleanup: effect() }; });
      }
    },
  };
  const module = loadTs('app/lib/nws/useNwsForecastPeriods.ts', {
    react, 'react-native': { AppState: { addEventListener: (_, callback) => { onResume = callback; return { remove() {} }; } } },
    '../net/apiBase': { apiUrl: x => x },
    '../net/fetchWithTimeout': { fetchWithTimeout: (url, _, options) => new Promise((resolve, reject) => requests.push({ url, options, resolve, reject })) },
  });
  const render = (lat, lon, enabled = true) => { cursor = 0; const state = module.useNwsForecastPeriods({ lat, lon, enabled }); const effects = pendingEffects; pendingEffects = []; effects.forEach(e => e()); return state; };
  const tick = () => new Promise(resolve => setImmediate(resolve));
  const payload = name => ({ ok: true, updatedAt: new Date().toISOString(), source: 'NOAA / NWS', periods: [{ name, endTime: new Date(Date.now() + 3600_000).toISOString() }] });
  const resolve = (request, name) => request.resolve({ ok: true, json: async () => payload(name) });
  try {
    render(33, -112); resolve(requests[0], 'A'); await tick();
    assert.equal(render(33, -112).data.periods[0].name, 'A');
    assert.equal(render(47, -122).data, null); // before effect/state updates
    requests[1].reject(new Error('offline')); await tick();
    assert.equal(render(47, -122).data, null); assert.match(render(47, -122).error, /this location/);
    render(34, -113); render(35, -114);
    resolve(requests[3], 'D'); await tick(); resolve(requests[2], 'late C'); await tick();
    assert.equal(render(35, -114).data.periods[0].name, 'D');
    onResume('background'); render(35, -114);
    assert.equal(requests[3].options.signal.aborted, true);
    assert.equal(requests.length, 4); // no extra request while backgrounded
    onResume('active'); render(35, -114); assert.equal(render(35, -114).data, null);
    resolve(requests[4], 'D refreshed'); await tick(); assert.equal(render(35, -114).data.periods[0].name, 'D refreshed');
    assert.equal(render(35, -114, false).data, null);
  } finally { slots.forEach(slot => slot?.cleanup?.()); }
});

test('aurora factors separate daylight/clouds/location and reject stale sources without probabilities', () => {
  const now = Date.parse('2026-12-30T18:00Z');
  const factors = aurora.auroraFactors({ latitude: 33, kp: 9, geomagneticTime: '2026-12-30T17:00Z', isDark: false,
    weatherTime: '2026-12-30T18:00Z', cloudPct: 100, now });
  assert.equal(factors.darkness, 'Daylight or twilight'); assert.equal(factors.clouds, '100% modeled cloud cover');
  assert.match(factors.ovation, /unavailable/); assert.doesNotMatch(factors.summary, /chance|probability/);
  const stale = aurora.auroraFactors({ latitude: null, kp: 9, geomagneticTime: '2026-12-28T17:00Z', isDark: true,
    weatherTime: '2026-12-28T18:00Z', cloudPct: 0, now });
  assert.match(stale.kp, /stale/); assert.match(stale.clouds, /stale/); assert.equal(stale.darkness, 'Darkness unavailable');
});

test('NWS zero/range wind and original words survive Worker normalization without model substitution', () => {
  const file = 'omniwx-api/src/index.ts';
  const safeNum = extractFunction(file, 'safeNum', { finiteNumber: numbers.finiteNumber });
  const nwsValueUnit = extractFunction(file, 'nwsValueUnit', { safeNum });
  const normalize = extractFunction(file, 'normalizeNwsForecastPeriod', { safeNum, nwsValueUnit });
  const parseWind = extractFunction(file, 'parseNwsWindMph');
  const raw = { windSpeed: '0 mph', windDirection: 'N', detailedForecast: 'Mostly clear. North wind 0 to 5 mph.',
    startTime: '2026-12-30T18:00:00-07:00', endTime: '2026-12-31T06:00:00-07:00', temperature: null, probabilityOfPrecipitation: { value: null } };
  const p = normalize(raw);
  assert.equal(parseWind(p.windSpeed), 0); assert.equal(parseWind('5 to 15 mph'), 10);
  assert.equal(parseWind(null), null); assert.equal(parseWind('Light and variable'), null);
  assert.equal(p.detailedForecast, raw.detailedForecast); assert.equal(p.windDirection, 'N');
  assert.equal(p.temperature, null); assert.equal(p.precipitationChancePct, null);
  assert.equal(Date.parse(p.startTime), Date.parse('2026-12-31T01:00Z'));
});

test('missing Worker interpolation is transparent/unavailable, never 100', () => {
  const sample = extractFunction('omniwx-api/src/index.ts', 'sampleSkyScoreBilinear', { lerp: (a,b,t) => a+(b-a)*t });
  assert.equal(sample({ get: () => null }, 1, 0.5, 0.5), null);
  assert.equal(sample({ get: () => ({ score: null }) }, 1, 0.5, 0.5), null);
  assert.equal(sample({ get: () => ({ score: 0 }) }, 1, 0.5, 0.5), 0);
});

test('presentation contracts withhold rather than replace missing recommendations', () => {
  const read = p => fs.readFileSync(p, 'utf8');
  assert.doesNotMatch(read('app/(tabs)/solar.tsx'), /auroraChancePct|Simple aurora likelihood/);
  assert.doesNotMatch(read('components/astro/AstroForecastTimeline.tsx'), /activity \* latitudeFit/);
  assert.doesNotMatch(read('app/(tabs)/maps.tsx'), /Math.round\(78 \+/);
  assert.doesNotMatch(read('app/(tabs)/index.tsx'), /n <= 1 \? n \* 100/);
  assert.match(read('app/lib/nws/useNwsForecastPeriods.ts'), /state.key === key/);
  assert.match(read('app/(tabs)/index.tsx'), /General land weather cannot assess/);
  assert.match(read('android/app/src/main/java/com/anonymous/weatherapp/car/OmniWeatherCarAppService.kt'), /CarSkyScore\(null, "Unavailable"/);
});

test('percent-only hourly fields keep 1 percent, and fog requires its participating inputs', () => {
  const file = 'components/land/NerdyHourlyTimeline.tsx';
  const asPct = extractFunction(file, 'asPct', { score100: numbers.score100 });
  assert.equal(asPct(1), 1); assert.equal(asPct(0.5), 0.5); assert.equal(asPct(null), null);
  const fog = extractFunction(file, 'scoreFogRisk', { clamp01: n => clamp(n, 0, 1) });
  assert.equal(fog(50, 50, null, 80), null); assert.equal(fog(50, 50, 0, null), null);
  assert.ok(fog(50, 50, 0, 80) > 50);
});

test('aurora weather hour uses the observing site zone including midnight boundaries', () => {
  const hours = [{ time: '2026-12-30T23:00' }, { time: '2026-12-31T00:00' }];
  const now = Date.parse('2026-12-31T07:30Z');
  assert.equal(aurora.currentAuroraHour(hours, 'America/Phoenix', now)?.time, '2026-12-31T00:00');
  assert.equal(aurora.currentAuroraHour(hours, 'America/Los_Angeles', now)?.time, '2026-12-30T23:00');
  assert.equal(aurora.currentAuroraHour(hours, null, now), null);
});

test('OVATION preserves dated provenance, valid zero and dateline sampling; missing/stale is unavailable', async () => {
  const module = loadTs('app/lib/aurora/ovation.ts');
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ 'Forecast Time': new Date().toISOString(), 'Observation Time': new Date().toISOString(), coordinates: [[180, 65, 0], [181, 65, 20], [0, null, null]] }) });
    const points = await module.fetchOvationPoints({ ttlMs: 0 });
    assert.equal(points.length, 2); assert.equal(points[0].prob, 0); assert.ok(points[0].forecastTime);
    assert.equal(module.sampleOvationAt(points, 65, -180), 0);
    assert.equal(module.sampleOvationAt([], 65, 0), null);
    assert.equal(module.sampleOvationAt(points, 0, 0), null);
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ 'Forecast Time': '2020-01-01 12:00:00', coordinates: [[180, 65, 80]] }) });
    await assert.rejects(module.fetchOvationPoints({ ttlMs: 0 }), /stale/);
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ coordinates: [[180, 65, 80]] }) });
    await assert.rejects(module.fetchOvationPoints({ ttlMs: 0 }), /timestamp/);
  } finally { globalThis.fetch = originalFetch; }
});

test('unavailable Sky Score hours cannot win or bridge an observing window', () => {
  const best = extractFunction('app/lib/astro/locationAstro.ts', 'pickBestWindow', { addHoursLocalIso: time => time + '+1h' });
  assert.equal(best([{ time: 'a', score: null }]).bestHour, null);
  const result = best([{ time: 'a', score: 80 }, { time: 'b', score: null }, { time: 'c', score: 75 }]);
  assert.equal(result.bestHour.time, 'a'); assert.equal(result.bestEndTime, 'a+1h');
});
