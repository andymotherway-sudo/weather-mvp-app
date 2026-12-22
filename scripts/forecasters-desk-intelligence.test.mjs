import assert from 'node:assert/strict';
import test from 'node:test';

import { buildForecastersDeskNarrative } from '../app/lib/nws/forecastersDeskNarrative.js';
import { buildForecastDiscussionRevision, forecastUncertainty } from '../app/lib/nws/forecastersDeskIntelligence.js';

function discussion(text, issuedAt) {
  return {
    afd: { text, issuedAt },
    hwo: null,
  };
}

test('discussion revisions compare structured weather developments instead of raw wording', () => {
  const previous = buildForecastersDeskNarrative(discussion(`
    .SHORT TERM...
    Breezy conditions develop Monday across the lower deserts.
    Light rain showers are possible Monday night over south-central Arizona.
  `, '2026-12-22T12:00:00Z'), { nowMs: Date.parse('2026-12-22T14:00:00Z') });
  const current = buildForecastersDeskNarrative(discussion(`
    .SHORT TERM...
    Breezy conditions develop Tuesday across the lower deserts.
    Light rain showers are possible Monday night over south-central Arizona.
    Cooler temperatures arrive Wednesday across the lower deserts.
  `, '2026-12-22T18:00:00Z'), { nowMs: Date.parse('2026-12-22T19:00:00Z') });

  const revisions = buildForecastDiscussionRevision(current, previous);
  assert.ok(revisions.some((change) => change.kind === 'timing' && /breezier/i.test(change.headline)));
  assert.ok(revisions.some((change) => change.kind === 'added' && /cooler temperatures/i.test(change.detail)));
  assert.equal(revisions.some((change) => /rain.*focus/i.test(change.headline)), false);
});

test('uncertainty is shown only when the current NWS language contains a qualifier', () => {
  const certain = buildForecastersDeskNarrative(discussion(`
    .SHORT TERM...
    Gusty southwest winds develop Tuesday across the lower deserts.
  `, '2026-12-22T12:00:00Z'));
  const conditional = buildForecastersDeskNarrative(discussion(`
    .SHORT TERM...
    Gusty southwest winds may develop Tuesday across the lower deserts.
  `, '2026-12-22T12:00:00Z'));

  assert.equal(forecastUncertainty(certain), null);
  assert.match(forecastUncertainty(conditional)?.detail ?? '', /may/i);
});

test('no prior structured discussion means no revision claims', () => {
  const current = buildForecastersDeskNarrative(discussion(`
    .SHORT TERM...
    Breezy conditions develop Tuesday across the lower deserts.
  `, '2026-12-22T12:00:00Z'));
  assert.deepEqual(buildForecastDiscussionRevision(current, null), []);
});

test('revision presentation preserves source-bound evidence and available atmospheric products', async () => {
  const [briefing, history] = await Promise.all([
    import('node:fs/promises').then(({ readFile }) => readFile(new URL('../components/wxlab/MeteorologistBriefing.tsx', import.meta.url), 'utf8')),
    import('node:fs/promises').then(({ readFile }) => readFile(new URL('../app/lib/nws/useNwsDeskHistory.ts', import.meta.url), 'utf8')),
  ]);

  assert.match(briefing, /What&apos;s Changed\?/);
  assert.match(briefing, /buildForecastDiscussionRevision/);
  assert.match(briefing, /forecastUncertainty/);
  assert.match(briefing, /product\.afdKeywords/);
  assert.match(briefing, /Official evidence:/);
  assert.match(history, /AsyncStorage/);
  assert.match(history, /two latest dated source products/);
});
