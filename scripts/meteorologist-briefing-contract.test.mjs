import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const readSource = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('meteorologist briefing keeps its narrative source-bound and preserves full products', async () => {
  const [briefing, land] = await Promise.all([
    readSource('components/wxlab/MeteorologistBriefing.tsx'),
    readSource('app/(tabs)/index.tsx'),
  ]);

  assert.match(briefing, /export function buildMeteorologistTimeline/);
  assert.match(briefing, /sourceSentences\(products\.hwo, 'HWO'\)/);
  assert.match(briefing, /sourceSentences\(products\.afd, 'AFD'\)/);
  assert.match(briefing, /sourceLabel/);
  assert.match(briefing, /The latest discussion does not identify discrete timed events/);
  assert.match(briefing, /Original NWS products/);
  assert.match(briefing, /complete .* source text/);
  assert.doesNotMatch(briefing, /slice\(0, 2200\)/);
  assert.match(briefing, /Forecaster qualification is retained/);
  assert.match(land, /MeteorologistBriefing/);
  assert.doesNotMatch(land, /function NwsDeskCard/);
});
