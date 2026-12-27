import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function loadTypeScriptModule(relativePath, transform = source => source) {
  const source = transform(await readFile(new URL(relativePath, import.meta.url), 'utf8'));
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
}

const skyScore = await loadTypeScriptModule('../app/lib/astro/skyScore.ts');
const marineSignal = await loadTypeScriptModule('../app/lib/nautical/conditionSignal.ts');
const aviation = await loadTypeScriptModule('../app/lib/aviation/normalize.ts');

const clearInput = {
  lat: 33.4,
  lon: -111.8,
  cloudLow: 0,
  cloudMid: 0,
  cloudHigh: 0,
  cloudTotal: 0,
  visibilityM: 24000,
  windMps: 1,
  gustMps: 2,
  humidityPct: 20,
  elevationM: 400,
  aerosolIndex: 0.1,
  bortleClass: 4,
};

test('Sky Score reports insufficient quality when cloud data is absent', () => {
  const result = skyScore.computeSkyScorePoint({
    input: { ...clearInput, cloudLow: null, cloudMid: null, cloudHigh: null, cloudTotal: null },
  });
  assert.equal(result.quality.status, 'insufficient');
  assert.match(skyScore.skyScoreSummary({ score: result.score, dataQuality: result.quality }), /Cloud forecast unavailable/);
});

test('Sky Score treats precipitation as an observing blocker even with clear cloud layers', () => {
  const result = skyScore.computeSkyScorePoint({
    input: { ...clearInput, precipitationMm: 0.4, weatherCode: 61 },
  });
  assert.equal(result.score < 10, true);
  assert.match(
    skyScore.skyScoreSummary({
      score: result.score,
      precipitationMm: 0.4,
      weatherCode: 61,
      dataQuality: result.quality,
    }),
    /precipitation limits observing/i,
  );
});

test('Sky Score treats overcast cloud cover as an observing blocker', () => {
  const result = skyScore.computeSkyScorePoint({
    input: { ...clearInput, cloudTotal: 100 },
  });
  assert.equal(result.score < 10, true);
  assert.match(
    skyScore.skyScoreSummary({ score: result.score, cloudTotal: 100, dataQuality: result.quality }),
    /overcast skies block observing/i,
  );
});

test('Space dashboard distinguishes a current model estimate from an observed sky condition', async () => {
  const solar = await readFile(new URL('../app/(tabs)/solar.tsx', import.meta.url), 'utf8');

  assert.match(solar, /Cloudy model estimate now/);
  assert.match(solar, /modeled estimate matters for daylight solar observing/);
  assert.match(solar, /It is not a local sky observation/);
  assert.match(solar, /daylight solar observing as well as night-sky viewing/);
  assert.match(solar, /sky and solar observing forecast/);
  assert.doesNotMatch(solar, /Overcast now \(\$\{Math\.round/);
});

test('Sky Score selects the advertised window over a tied rounded peak', () => {
  const hours = [
    { time: '2026-11-29T20:00:00-07:00', score: 82, cloudLow: 10 },
    { time: '2026-11-29T22:00:00-07:00', score: 82, cloudLow: 65 },
  ];
  const selected = skyScore.selectSkyScoreCloudHour({
    hours,
    bestStartTime: '2026-11-29T22:00:00-07:00',
    peakScore: 82,
  });
  assert.equal(selected?.cloudLow, 65);
});

test('Sky Score selection falls back safely when the canonical window is unavailable', () => {
  const selected = skyScore.selectSkyScoreCloudHour({
    hours: [{ time: '2026-11-29T20:00:00-07:00', score: 73 }],
    bestStartTime: '2026-11-29T22:00:00-07:00',
    peakScore: 73,
  });
  assert.equal(selected?.score, 73);
  assert.equal(skyScore.selectSkyScoreCloudHour({ hours: [], peakScore: 73 }), null);
});

test('Marine signal does not treat missing wind and waves as calm', () => {
  const result = marineSignal.getMarineConditionSignal({ waveM: null, windKts: null, gustKts: null });
  assert.equal(result.level, 'Unknown');
  assert.equal(result.completeness, 'none');
  assert.match(result.text, /unavailable/);
});

test('Aviation normalization preserves missing times and flight levels as unavailable', () => {
  const result = aviation.normalizeAviationFeature({
    id: 'missing-observation-fields',
    geometry: { type: 'Point', coordinates: [-111.8, 33.4] },
    properties: { productKey: 'pirep', hazardKey: 'TURB', sourceProduct: 'PIREP' },
  });
  assert.equal(result?.issuedAt, null);
  assert.equal(result?.baseFt, null);
  assert.equal(result?.topFt, null);
});

test('Elevation is bounded, and neither terrain nor missing clouds can manufacture a window', () => {
  const score = (changes) => skyScore.computeSkyScorePoint({
    input: { ...clearInput, ...changes }, moonIsUp: false, darknessScore: 1,
  }).score;
  assert.equal(score({ elevationM: null }), score({ elevationM: 0 }));
  assert.ok(score({ elevationM: 2500 }) > score({ elevationM: 0 }));
  assert.equal(score({ elevationM: 2500 }), score({ elevationM: 5000 }));
  assert.equal(score({ cloudLow: null, cloudMid: null, cloudHigh: null, cloudTotal: null }), 0);
  assert.ok(score({ elevationM: 2500, precipitationMm: 1 }) <= 8);
  for (let cloud = 76; cloud <= 100; cloud++) {
    const drop = score({ cloudTotal: cloud - 1 }) - score({ cloudTotal: cloud });
    assert.ok(drop >= 0 && drop <= 9, `Unexpected step at ${cloud}%`);
  }
  assert.ok(score({ cloudTotal: 94 }) - score({ cloudTotal: 95 }) <= 1);
});

test('Map and local forecast use the same cloud and rain limit', async () => {
  const read = async path => readFile(new URL(path, import.meta.url), 'utf8');
  const limit = source => source.match(/function limitSkyWeather[^]*?\n}/)[0];
  assert.equal(limit(await read('../omniwx-api/src/index.ts')), limit(await read('../app/lib/astro/skyScore.ts')));
});

// Exercise the pure window helpers without booting React Native.
const windows = await loadTypeScriptModule('../app/lib/astro/locationAstro.ts', source =>
  source.slice(source.indexOf('function parseLocalDate'), source.indexOf('function pickDarkestWindowPrecise')) +
  '\nexport { pickBestWindow, tonightRows, siteClock };');
const hour = (time, score, gustMps = 4) => ({
  time, timeLabel: time.slice(11), score, gustMps, isNight: true, visibilityM: 20000, humidityPct: 50,
});
test('Near-peak setup advice respects gusts, visibility and gaps', () => {
  const peak = hour('2026-12-26T20:00', 85, 10);
  const next = hour('2026-12-26T21:00', 82);
  const best = windows.pickBestWindow([peak, next], 1800);
  assert.match(best.fieldOutlook, /1800 m.*Calmer setup at 21:00/);
  assert.equal(best.bestHour, peak);
  assert.doesNotMatch(windows.pickBestWindow([peak, { ...next, visibilityM: null }]).fieldOutlook, /Calmer/);
  const gap = windows.pickBestWindow([peak, { ...next, cloudUnavailable: true }, hour('2026-12-26T22:00', 84)]);
  assert.equal(gap.bestEndTime.slice(11,16), '21:00');
  assert.equal(windows.pickBestWindow([{ ...peak, cloudUnavailable: true }]).bestHour, null);
  assert.equal(windows.pickBestWindow([{ ...peak, score: 34 }]).bestStartTime, undefined);
});

test('Tonight excludes earlier hours and later nights in the selected location', () => {
  const sun = { todaySunrise: '2026-12-26T07:00', todaySunset: '2026-12-26T17:30', tomorrowSunrise: '2026-12-27T07:00' };
  const rows = ['26T05', '26T18', '26T20', '27T02', '27T21'].map(t => hour('2026-12-' + t + ':00', 80));
  const at = stamp => windows.tonightRows(rows, windows.siteClock(new Date(stamp), 'America/Phoenix'), sun);
  assert.deepEqual(at('2026-12-27T03:15Z'), rows.slice(2, 4));
  assert.deepEqual(at('2026-12-26T12:15Z'), rows.slice(0, 1));
});

test('Worker preserves numeric terrain, rejects missing elevation and handles rain on maps', async () => {
  const worker = await loadTypeScriptModule('../omniwx-api/src/index.ts', source => {
    const functions = ['terrainMeters', 'limitSkyWeather', 'limitedSkyWeather', 'computeCloudPenaltyCanonical'];
    return 'const clamp01 = n => Math.min(1, Math.max(0,n)); const pct01Sky = n => n == null ? null : clamp01(n/100);\n' +
      functions.map(name => {
        const start = source.indexOf('function ' + name + '(');
        return 'export ' + source.slice(start, source.indexOf('\n}', start) + 2);
      }).join('\n');
  });
  assert.equal(worker.terrainMeters(null), null);
  assert.equal(worker.terrainMeters(0), 0);
  assert.equal(worker.terrainMeters(1650), 1650);
  assert.equal(worker.limitedSkyWeather({cloudTotal: 0, weatherCode: 61}, 0.9), 0.08);
  assert.equal(worker.limitedSkyWeather({cloudTotal: 95}, 0.9), 0.08);
  assert.equal(worker.limitedSkyWeather({cloudTotal: 0}, 0.9), 0.9);
});
