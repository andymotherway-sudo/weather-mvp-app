import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const tutorial = readFileSync(new URL('../app/lib/learn/tutorial.ts', import.meta.url), 'utf8');
const topics = readFileSync(new URL('../app/lib/learn/topics.ts', import.meta.url), 'utf8');

test('Explore OMNIwx keeps every product chapter and stable chapter identifiers', () => {
  const chapterIds = [
    'getting-started', 'land-weather', 'hourly-weather', 'almanac', 'maps-storm-scope',
    'astronomy-astro-map', 'solar-space-weather', 'nautical', 'aviation', 'extremes',
    'wxlearn', 'widgets-android-auto', 'understanding-data',
  ];

  for (const id of chapterIds) assert.match(tutorial, new RegExp(`id: '${id}'`));
  assert.match(tutorial, /title: 'Explore OMNIwx'/);
  assert.doesNotMatch(tutorial, /assets\/tutorial|guide-page-|require\(/);
});

test('related wxLearn references resolve to current topic identifiers', () => {
  const topicIds = new Set([...topics.matchAll(/^\s*id: '([^']+)'/gm)].map((match) => match[1]));
  const references = [...tutorial.matchAll(/relatedTopicIds: \[([^\]]*)\]/g)]
    .flatMap((match) => [...match[1].matchAll(/'([^']+)'/g)].map((id) => id[1]));

  assert.ok(references.length > 0, 'chapters should link to wxLearn topics');
  for (const id of references) assert.ok(topicIds.has(id), `missing wxLearn topic: ${id}`);
});
