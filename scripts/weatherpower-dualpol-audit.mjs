// Public-provider delivery audit; no credentials or authenticated endpoints.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const root = 'https://weatherpower.app/wpcc-render/api/radar';
const output = 'builds/weatherpower-dualpol';
mkdirSync(output, { recursive: true });
async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  assert.equal(response.status, 200, `Provider HTTP ${response.status}`);
  return response;
}
const catalog = await (await get(`${root}/products`)).json();
const selected = catalog.products.filter(p => ['N0C', 'N0X'].includes(p.code));
assert.equal(selected.length, 2);
assert.equal(selected.find(p => p.code === 'N0C').units, '');
assert.equal(selected.find(p => p.code === 'N0X').units, 'dB');
writeFileSync(`${output}/catalog.json`, JSON.stringify(selected, null, 2));
const results = [];
for (const site of ['ATX', 'IWA']) for (const product of ['N0C', 'N0X']) for (const minutes of [60, 120, 180]) {
  const data = await (await get(`${root}/history?site=${site}&product=${product}&minutes=${minutes}`)).json();
  assert.equal(data.site, site); assert.equal(data.product, product);
  assert.equal(data.units, product === 'N0C' ? '' : 'dB');
  assert.ok(data.frames.length > 0);
  const frames = [...data.frames].sort((a,b) => a.valid.localeCompare(b.valid));
  assert.ok(Date.now() - Date.parse(frames.at(-1).valid) < 30 * 60_000);
  for (const f of frames) assert.equal(f.key, `${site}_${product}_${new Date(f.valid).toISOString().slice(0,19).replace(/[-T:]/g,'_')}`);
  const result = { site, product, minutes, units: data.units, frames: frames.length, newest: frames.at(-1).valid };
  if (minutes === 180) {
    writeFileSync(`${output}/${site}-${product}.json`,JSON.stringify(data,null,2));
    const key = frames.at(-1).key;
    const [x,y] = site === 'ATX' ? [20,44] : [23,51];
    const bytes = Buffer.from(await (await get(`${root}/tile/${key}/7/${x}/${y}.png`)).arrayBuffer());
    assert.equal(bytes.subarray(0,8).toString('hex'), '89504e470d0a1a0a');
    writeFileSync(`${output}/${site}-${product}.png`, bytes);
    result.tile = { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  }
  results.push(result); console.log(JSON.stringify(result));
}
writeFileSync(`${output}/results.json`,JSON.stringify({ checkedAt: new Date().toISOString(), results },null,2));
