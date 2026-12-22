import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const readSource = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('atmospheric analysis is image-first, source-bound, and uses the shared glass system', async () => {
  const [board, hook, worker, land] = await Promise.all([
    readSource('components/wxlab/AtmosphericAnalysisBoard.tsx'),
    readSource('app/lib/nws/useAtmosphericAnalysis.ts'),
    readSource('omniwx-api/src/index.ts'),
    readSource('app/(tabs)/index.tsx'),
  ]);

  assert.match(board, /<Card style=\{styles\.card\}>/);
  assert.match(board, /theme\.semantic\.glass\.subtle/);
  assert.match(board, /Gesture\.Pinch/);
  assert.match(board, /Gesture\.Pan/);
  assert.match(board, /ProductViewer/);
  assert.match(board, /formatProductTime/);
  assert.match(board, /featuredDiagnostics = diagnostics\.slice\(0, 2\)/);
  assert.match(board, /remainingDiagnostics = diagnostics\.slice\(2\)/);
  assert.match(board, /More analyses/);
  assert.match(board, /Original legend and units/);
  assert.match(board, /productSource/);
  assert.match(hook, /\/api\/nws\/atmospheric-analysis/);
  assert.match(land, /useAtmosphericAnalysis/);
  assert.match(worker, /ATMOSPHERIC_ANALYSIS_PRODUCTS/);
  assert.match(worker, /wpc-surface-analysis/);
  assert.match(worker, /spc-precipitable-water/);
  assert.match(worker, /spc-surface-cape/);
  assert.match(worker, /spc-pressure-tendency/);
  assert.match(worker, /spc-mid-level-lapse-rates/);
  assert.match(worker, /coverage: "regional-sector"/);
  assert.match(worker, /This regional SPC sector is not verified for your location/);
  assert.match(board, /product\.group === 'diagnostic' && product\.availability === 'available'/);
  assert.match(board, /Regional diagnostics unavailable for this location/);
  assert.doesNotMatch(board, /No location-verified regional diagnostic maps are available right now/);
  assert.doesNotMatch(board, /surfaceScrim/);
  assert.match(worker, /withinConus/);
  assert.match(worker, /atmospheric-analysis\/image/);
  assert.match(worker, /contentType\.startsWith\("image\/"\)/);
  assert.doesNotMatch(worker, /filter_gfs/);
});
