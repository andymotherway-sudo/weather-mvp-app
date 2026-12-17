import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const readSource = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('forecasters desk keeps scientific context source-bound and preserves the full AFD by default', async () => {
  const [briefing, land] = await Promise.all([
    readSource('components/wxlab/MeteorologistBriefing.tsx'),
    readSource('app/(tabs)/index.tsx'),
  ]);

  assert.match(briefing, /export function buildPatternSignals/);
  assert.match(briefing, /export function buildWeatherDevelopments/);
  assert.match(briefing, /Discussion-derived conceptual analysis/);
  assert.match(briefing, /Not a live surface analysis or upper-air chart/);
  assert.match(briefing, /Weather developments/);
  assert.match(briefing, /Forecaster discussion/);
  assert.match(briefing, /defaultExpanded/);
  assert.match(briefing, /<SourceProduct product=\{desk\.products\.afd\} label="Area Forecast Discussion" defaultExpanded/);
  assert.match(briefing, /complete .* source text/);
  assert.doesNotMatch(briefing, /slice\(0, 2200\)/);
  assert.match(land, /MeteorologistBriefing/);
  assert.doesNotMatch(land, /function NwsDeskCard/);
});
