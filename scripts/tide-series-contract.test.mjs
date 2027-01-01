import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const apiUrl = new URL('../app/lib/nautical/api.ts', import.meta.url);
const chartUrl = new URL('../components/nautical/TidePredictionChart.tsx', import.meta.url);

test('tide curve uses NOAA interval predictions instead of an inferred wave', async () => {
  const [api, chart] = await Promise.all([
    readFile(apiUrl, 'utf8'),
    readFile(chartUrl, 'utf8'),
  ]);

  assert.match(api, /interval: '15'/);
  assert.match(api, /time_zone: 'gmt'/);
  assert.match(api, /datum: 'MLLW'/);
  assert.match(api, /tideSeries: TideSeriesPoint\[\]/);
  assert.match(chart, /48-hour NOAA interval predictions/);
  assert.match(chart, /Interval tide predictions are unavailable for this station/);
  assert.doesNotMatch(chart, /Math\.sin/);
});

test('only tide events within the interval series domain are labeled', async () => {
  const [chart, nautical] = await Promise.all([
    readFile(chartUrl, 'utf8'),
    readFile(new URL('../app/(tabs)/nautical.tsx', import.meta.url), 'utf8'),
  ]);

  assert.match(chart, /eventTime >= start && eventTime <= end/);
  assert.match(chart, /visibleEvents/);
  assert.match(nautical, /const tidePredictionsToShow = showAllTideEvents/);
  assert.match(nautical, /upcomingTidePredictions\.slice\(0, 4\)/);
  assert.match(nautical, /Show all \$\{upcomingTidePredictions\.length\} upcoming events/);
  assert.match(nautical, /Tide Predictions \(wxLab\)<\/Text>\r?\n            <TidePredictionChart/);
});
