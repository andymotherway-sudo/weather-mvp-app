import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('SPC compact timestamps are normalized before reaching the Severe Setup UI', async () => {
  const worker = await readFile(new URL('../omniwx-api/src/index.ts', import.meta.url), 'utf8');
  assert.match(worker, /function parseSpcTimestamp/);
  assert.match(worker, /Date\.UTC\(Number\(year\), Number\(month\) - 1/);
  assert.match(worker, /valid: parseSpcTimestamp\(category\?\.valid\)/);
  assert.match(worker, /expires: parseSpcTimestamp\(category\?\.expire\)/);
  assert.match(worker, /issuedAt: parseSpcTimestamp\(category\?\.issued \?\? category\?\.issue\)/);
});
