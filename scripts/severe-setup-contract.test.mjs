import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const readSource = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('severe setup translates official SPC shorthand without changing its meaning', async () => {
  const [worker, hook, land] = await Promise.all([
    readSource('omniwx-api/src/index.ts'),
    readSource('app/lib/nws/useNwsDesk.ts'),
    readSource('app/(tabs)/index.tsx'),
  ]);

  assert.match(worker, /TSTM: "General thunderstorms"/);
  assert.match(worker, /function spcOfficialCode/);
  assert.match(worker, /officialCode: spcOfficialCode/);
  assert.match(worker, /function parseSpcTimestamp/);
  assert.match(worker, /issuedAt: parseSpcTimestamp\(category\?\.issued \?\? category\?\.issue\)/);
  assert.match(hook, /officialCode: string \| null/);
  assert.match(hook, /issuedAt: string \| null/);
  assert.match(land, /The SPC places this area in its broad general-thunderstorm outlook/);
  assert.match(land, /SPC general thunderstorm area \(TSTM\)/);
  assert.match(land, /This does not rule out ordinary thunderstorms/);
  assert.match(land, /SPC point probability fields are unavailable for this outlook/);
  assert.match(land, /Recent NWS alert updates/);
  assert.doesNotMatch(land, /\{item\.value == null \? '—'/);
});
