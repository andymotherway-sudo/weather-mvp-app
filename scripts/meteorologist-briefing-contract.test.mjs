import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const readSource = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('forecasters desk keeps scientific context source-bound and preserves the full AFD by default', async () => {
  const [briefing, land, narrative] = await Promise.all([
    readSource('components/wxlab/MeteorologistBriefing.tsx'),
    readSource('app/(tabs)/index.tsx'),
    readSource('app/lib/nws/forecastersDeskNarrative.js'),
  ]);

  assert.match(briefing, /buildForecastersDeskNarrative/);
  assert.match(narrative, /function sourceSentences/);
  assert.match(narrative, /function candidateRecords/);
  assert.match(narrative, /function mechanismRecords/);
  assert.match(narrative, /function isSupportedImpact/);
  assert.match(narrative, /sourceReference/);
  assert.match(narrative, /localImpact/);
  assert.match(narrative, /cause:/);
  assert.match(narrative, /module\.exports = \{ buildForecastersDeskNarrative \}/);
  assert.match(briefing, /The Big Picture/);
  assert.match(briefing, /What to Expect/);
  assert.match(briefing, /Why It&apos;s Happening/);
  assert.match(briefing, /Original NWS discussion/);
  assert.match(briefing, /Forecaster&apos;s Desk/);
  assert.match(briefing, /import \{ Card \}/);
  assert.match(briefing, /<Card style=\{styles\.card\}>/);
  assert.match(briefing, /theme\.semantic\.glass\.subtle/);
  assert.match(briefing, /card: \{[^}]*borderWidth: 0[^}]*shadowOpacity: 0[^}]*elevation: 0/);
  assert.match(briefing, /sourceProduct: \{[^}]*backgroundColor: theme\.semantic\.glass\.subtle[^}]*borderWidth: 0/);
  assert.match(briefing, /defaultExpanded/);
  assert.match(briefing, /function sourceSections/);
  assert.match(briefing, /sourceNav/);
  assert.match(briefing, /activeSectionId/);
  assert.match(briefing, /<SourceProduct product=\{desk\.products\.afd\} label="Area Forecast Discussion"/);
  assert.match(briefing, /scienceExpanded/);
  assert.match(briefing, /Atmospheric context from the local forecaster/);
  assert.match(briefing, /complete .* source text/);
  assert.doesNotMatch(briefing, /slice\(0, 2200\)/);
  assert.doesNotMatch(briefing, /FORECASTER HEADLINE/);
  assert.doesNotMatch(briefing, /Weather developments/);
  assert.doesNotMatch(briefing, /distinct developments/);
  assert.doesNotMatch(briefing, /synopticDiagram/);
  assert.doesNotMatch(briefing, /Local forecast update/);
  assert.doesNotMatch(briefing, /Forecast development/);
  assert.match(land, /MeteorologistBriefing/);
  assert.match(land, /AtmosphericAnalysisBoard/);
  assert.doesNotMatch(land, /function NwsDeskCard/);
});

test('forecasters desk strips feed control text and keeps source-backed impacts separate from mechanisms', async () => {
  const [briefing, narrative] = await Promise.all([
    readSource('components/wxlab/MeteorologistBriefing.tsx'),
    readSource('app/lib/nws/forecastersDeskNarrative.js'),
  ]);

  assert.match(narrative, /replace\(\/\^&&\\s\*\//);
  assert.match(narrative, /SECTION_KEY/);
  assert.match(narrative, /ISSUANCE_LINE/);
  assert.match(narrative, /sharesMeaning/);
  assert.match(narrative, /isSupportedImpact/);
  assert.match(narrative, /AFDs often use a leading hyphen/);
  assert.match(narrative, /replace\(\/\^\(\?:\[-\*•\]\+\|\\d\+\[\.\)\]\)\\s\+\//);
  assert.match(narrative, /Pacific Northwest/);
  assert.match(narrative, /sourceReference\.text === candidate\.text/);
  assert.match(briefing, /Atmospheric context from the local forecaster/);
  assert.match(briefing, /expandedSignalId/);
  assert.match(briefing, /Expand.*discussion evidence/);
  assert.match(briefing, /numberOfLines=\{expanded \? undefined : 2\}/);
  assert.match(briefing, /Explore \{signal\.label\.toLowerCase\(\)\} in wxLearn/);
  assert.match(narrative, /\?\:\\d\{3\}\\s\+\)\?\(\?:FXUS/);
});
