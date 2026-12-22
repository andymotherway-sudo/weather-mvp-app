import assert from 'node:assert/strict';
import test from 'node:test';
import { buildForecastersDeskNarrative } from '../app/lib/nws/forecastersDeskNarrative.js';

const fixture = (text) => ({ afd: { text }, hwo: null });

function output(narrative) {
  return [
    `Big Picture: ${narrative.bigPicture ?? 'None'}`,
    ...narrative.developments.map((event) => `${event.timing} | ${event.headline} | ${event.localImpact}`),
    ...narrative.mechanisms.map((mechanism) => `Why: ${mechanism.label} | ${mechanism.evidence}`),
  ].join('\n');
}

const phoenixDecember17 = fixture(`
000 FXUS65 KPSR 171841
Area Forecast Discussion
1141 AM MST Thu Dec 17 2026
.SHORT TERM...
Tranquil weather conditions will prevail through the weekend with weak ridging currently sitting across the region.
The dry air in place will keep skies essentially clear the entire period.
.LONG TERM...
A weather system early next week will result in widespread breezy to windy conditions as well as light precipitation chances mainly across the Arizona High Terrain.
Temperatures Monday are likely to hold just above seasonal normals, but a strong cold front surge remains uncertain.
A large Pacific trough is forecast to enter the Pacific Northwest Sunday.
$$
`);

const monsoonFixture = fixture(`
.SHORT TERM...
Excessive heat continues across the lower deserts through Friday, with highs near 110 degrees.
Increasing moisture will support a slight chance of afternoon thunderstorms over the higher terrain Saturday and Sunday.
Outflow winds may reach adjacent desert communities late each afternoon.
.LONG TERM...
A subtropical ridge shifts east early next week, allowing deeper moisture to move into south-central Arizona.
`);

const winterFrontFixture = fixture(`
.SHORT TERM...
Mild and dry conditions persist through Monday across the lower deserts.
A cold front Tuesday will bring widespread rain to south-central Arizona and gusty southwest winds in the afternoon.
Snow levels lower Tuesday night, with accumulating snow possible above 6000 feet.
.LONG TERM...
The front is supported by a deep trough moving inland from the Pacific.
`);

const coastalFogFixture = fixture(`
.SHORT TERM...
Low clouds and patchy fog redevelop near the coast overnight and may affect the Monday morning commute.
Clearing is expected by afternoon, followed by mild temperatures inland through Tuesday.
.LONG TERM...
High pressure briefly rebuilds over the region before a weak front approaches late week.
`);

test('December 17 Phoenix discussion separates the dry baseline, local wind impact, and upstream trough', () => {
  const narrative = buildForecastersDeskNarrative(phoenixDecember17);
  assert.match(narrative.bigPicture ?? '', /Dry, tranquil weather holds through the weekend/i);
  assert.equal(narrative.developments.filter((event) => event.category === 'sky').length, 0);
  assert.equal(narrative.developments.filter((event) => /Pacific trough/i.test(event.localImpact)).length, 0);
  assert.equal(narrative.developments.filter((event) => /cold front surge/i.test(event.localImpact)).length, 0);
  const wind = narrative.developments.find((event) => event.category === 'wind');
  assert.ok(wind);
  assert.match(wind.headline, /wind/i);
  assert.match(wind.localImpact, /Arizona High Terrain/i);
  assert.notEqual(wind.headline.toLowerCase(), wind.localImpact.toLowerCase());
  assert.equal(wind.cause, null);
  assert.ok(narrative.mechanisms.some((mechanism) => /ridge/i.test(mechanism.label)));
  console.log(`\n[December 17 Phoenix]\n${output(narrative)}`);
});

test('monsoon fixture preserves heat, terrain storms, and outflow as distinct local developments', () => {
  const narrative = buildForecastersDeskNarrative(monsoonFixture);
  assert.match(narrative.bigPicture ?? '', /warmer than normal|conditions/i);
  assert.ok(narrative.developments.some((event) => event.category === 'precipitation' && /higher terrain/i.test(event.localImpact)));
  assert.ok(narrative.developments.some((event) => event.category === 'wind' && /Outflow/i.test(event.localImpact) && /each afternoon/i.test(event.timing)));
  assert.ok(narrative.mechanisms.some((mechanism) => /ridge|Moisture/i.test(mechanism.label)));
  console.log(`\n[Monsoon]\n${output(narrative)}`);
});

test('winter front fixture groups impacts by weather change and keeps the trough as science context', () => {
  const narrative = buildForecastersDeskNarrative(winterFrontFixture);
  assert.match(narrative.bigPicture ?? '', /Dry, tranquil weather holds through Monday/i);
  assert.match(narrative.bigPicture ?? '', /next shift in the pattern arrives Tuesday/i);
  assert.ok(narrative.developments.some((event) => event.category === 'precipitation' && /south-central Arizona/i.test(event.localImpact)));
  assert.ok(narrative.developments.some((event) => event.category === 'precipitation' && /Snow levels/i.test(event.localImpact)));
  assert.equal(narrative.developments.filter((event) => /deep trough/i.test(event.localImpact)).length, 0);
  assert.equal(narrative.mechanisms.filter((mechanism) => /cold front Tuesday will bring/i.test(mechanism.evidence)).length, 0);
  assert.ok(narrative.mechanisms.some((mechanism) => /deep trough/i.test(mechanism.evidence)));
  console.log(`\n[Winter front]\n${output(narrative)}`);
});

test('one NWS sentence containing rain and wind creates one local development', () => {
  const narrative = buildForecastersDeskNarrative(fixture(`
.SHORT TERM...
A cold front Tuesday will bring widespread rain to south-central Arizona and gusty southwest winds in the afternoon.
`));
  assert.equal(narrative.developments.length, 1);
  assert.equal(narrative.developments[0].category, 'precipitation');
  assert.match(narrative.developments[0].headline, /Rain chance Tuesday/i);
  assert.match(narrative.developments[0].localImpact, /Gusty southwest winds/i);
  assert.notEqual(narrative.developments[0].headline.toLowerCase(), narrative.developments[0].localImpact.toLowerCase());
});

test('coastal fog fixture retains uncertainty and does not manufacture a late-week frontal impact', () => {
  const narrative = buildForecastersDeskNarrative(coastalFogFixture);
  assert.ok(narrative.developments.some((event) => /fog/i.test(event.headline) && /may affect/i.test(event.localImpact)));
  assert.equal(narrative.developments.filter((event) => /weak front/i.test(event.localImpact)).length, 0);
  assert.ok(narrative.mechanisms.some((mechanism) => /Pressure/i.test(mechanism.label)));
  console.log(`\n[Coastal fog]\n${output(narrative)}`);
});

test('timeline timing only uses real forecast periods, never prose fragments', () => {
  const narrative = buildForecastersDeskNarrative(fixture(`
.SHORT TERM...
Breezy conditions will continue today.
Light desert rain showers and mountain snow will be possible late tonight into early Tuesday.
This system will continue through the entire western CONUS, bringing colder temperatures to the region.
`));
  const times = narrative.developments.map((event) => event.timing.toLowerCase());
  assert.ok(times.includes('late tonight'));
  assert.ok(!times.some((time) => /by possible|through the entire/.test(time)));
  assert.ok(narrative.developments.some((event) => /cooler temperatures/i.test(event.headline)));
});

test('expired overnight wording and repeated cooling do not create future duplicate developments', () => {
  const narrative = buildForecastersDeskNarrative({
    afd: {
      issuedAt: '2026-12-21T23:00:00Z',
      text: `.SHORT TERM...\nLight desert rain showers will end overnight.\nCooler temperatures continue through Thursday.\nCooler temperatures arrive Wednesday in the lower deserts.`,
    },
    hwo: null,
  }, { nowMs: Date.parse('2026-12-22T18:00:00Z') });
  assert.equal(narrative.developments.some((event) => /rain|snow/i.test(event.headline)), false);
  assert.equal(narrative.developments.filter((event) => event.category === 'temperature').length, 1);
});
