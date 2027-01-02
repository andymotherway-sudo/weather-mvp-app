import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTs } from './helpers/load-ts.mjs';

const presentation = await loadTs(new URL('../app/lib/astro/forecastPresentation.ts', import.meta.url));
const earthDisk = await loadTs(new URL('../app/lib/spaceweather/earthDisk.ts', import.meta.url));

const fixture = {
  tonightHours: [{ time: '2027-01-01T18:00', score: 80 }],
  hours: Array.from({ length: 72 }, (_, index) => ({ time: `2027-01-${String(1 + Math.floor(index / 24)).padStart(2, '0')}T${String(index % 24).padStart(2, '0')}:00`, score: index % 2 ? 60 : 70 })),
};

test('Tonight and Full Hourly select the intended existing rows without interpolation', () => {
  assert.equal(presentation.selectAstroForecastHours(fixture, 'tonight'), fixture.tonightHours);
  assert.equal(presentation.selectAstroForecastHours(fixture, 'hourly'), fixture.hours);
  assert.equal(presentation.selectAstroForecastHours(fixture, 'hourly').length, 72);
});

test('forecast titles identify the selected time horizon', () => {
  assert.equal(presentation.astroForecastTitle('tonight'), "Tonight's Hourly Forecast");
  assert.equal(presentation.astroForecastTitle('hourly'), '72-Hour Night Sky Forecast');
});

test('Earth View reuses stable image URLs but manual refresh can bypass the native cache', async () => {
  const cached = await earthDisk.fetchLatestTerminatorEarthDisk('east');
  const refreshed = await earthDisk.fetchLatestTerminatorEarthDisk('east', true);
  assert.match(cached.imageUrl, /GOES19\/ABI\/FD\/GEOCOLOR\/1808x1808\.jpg$/);
  assert.match(refreshed.imageUrl, /GOES19\/ABI\/FD\/GEOCOLOR\/1808x1808\.jpg\?refresh=\d+$/);
});
