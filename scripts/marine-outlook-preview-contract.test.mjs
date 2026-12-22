import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const previewUrl = new URL('../components/nautical/MarineOutlookPreview.tsx', import.meta.url);
const fixtureUrl = new URL('../app/lib/nautical/marineForecastPreviewFixture.ts', import.meta.url);
const nauticalUrl = new URL('../app/(tabs)/nautical.tsx', import.meta.url);

test('Marine Outlook preview remains fixture-only and is not rendered on the live Nautical screen', async () => {
  const [preview, fixture, nautical] = await Promise.all([
    readFile(previewUrl, 'utf8'),
    readFile(fixtureUrl, 'utf8'),
    readFile(nauticalUrl, 'utf8'),
  ]);

  assert.match(preview, /FIXTURE DATA/);
  assert.match(preview, /not your selected location/);
  assert.match(preview, /totalWave/);
  assert.match(preview, /primarySwell/);
  assert.match(preview, /windWave/);
  assert.doesNotMatch(fixture, /fetch\(/);
  assert.match(fixture, /Design-review-only data/);
  assert.doesNotMatch(nautical, /MARINE_OUTLOOK_PREVIEW_FIXTURE/);
  assert.doesNotMatch(nautical, /MarineOutlookPreview/);
});
