import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import type { Content, ZoneDef } from './content/types.ts';
import { threatNear, zoneDamageMix } from './threat.ts';

const content: Content = loadContent();
const caves: ZoneDef = must(content.zones.get('under_hall_2'), 'caves');

void test('a zone is counted once, so a level gained or another look at loot does not count it again', (): void => {
  const mix = zoneDamageMix(content, caves);
  assert.equal(zoneDamageMix(content, caves), mix);
  assert.equal(threatNear(content, [caves.id], caves, caves.level).zones[0]?.mix, mix);
  assert.equal(threatNear(content, [caves.id], caves, caves.level + 1).zones[0]?.mix, mix);
});

void test('another zone or other content is counted on its own', (): void => {
  const mix = zoneDamageMix(content, caves);
  const twin = zoneDamageMix(content, { ...caves });
  assert.notEqual(twin, mix);
  assert.deepEqual(twin, mix);
  assert.deepEqual(zoneDamageMix(content, { ...caves, packs: [] }), { physical: 1, storm: 0, frost: 0, fire: 0, shadow: 0 });
  assert.deepEqual(zoneDamageMix({ ...content, monsters: new Map() }, caves), { physical: 1, storm: 0, frost: 0, fire: 0, shadow: 0 });
  assert.equal(zoneDamageMix(content, caves), mix);
});
