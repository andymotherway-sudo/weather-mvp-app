import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';

// Explicit, bounded public-provider audit. No production changes or credentials.
if (!process.argv.includes('--live')) {
  console.error('Use --live to audit public WeatherPower rotation histories.');
  process.exit(1);
}
const expected = [
  { product: 'rotation', label: 'low-level', prefix: 'RotationTrack30min_' },
  { product: 'rotation_mid', label: 'mid-level', prefix: 'RotationTrackML30min_' },
];
const findings = [];
for (const item of expected) {
  for (const minutes of [60, 120, 180]) {
    const url = new URL('https://weatherpower.app/wpcc-render/api/mrms/history');
    url.search = new URLSearchParams({ product: item.product, window: '30', minutes: String(minutes), step: '4' }).toString();
    const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
    assert.equal(response.status, 200, `History HTTP error for ${item.product}`);
    const body = await response.json();
    assert.ok(Array.isArray(body.frames) && body.frames.length > 0, 'No frames available for identity validation');
    const mismatches = body.frames.filter(frame => !String(frame.key).startsWith(item.prefix));
    findings.push({ product: item.product, requestedWindow: 30, minutes, providerLabel: body.label,
      expectedPrefix: item.prefix, frames: body.frames.length, mismatchedFrames: mismatches.length,
      firstKey: body.frames[0].key, latestKey: body.frames.at(-1).key, latestTime: body.frames.at(-1).valid });
  }
}
const report = { checkedAt: new Date().toISOString(), reference: 'https://www.nssl.noaa.gov/projects/mrms/operational/tables.php', findings };
writeFileSync('builds/weatherpower-rotation-audit.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
// A mismatch is an integration blocker, not permission to silently swap labels.
if (findings.some(item => item.mismatchedFrames > 0)) process.exitCode = 2;
