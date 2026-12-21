import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { World } from '../../sim/world/types.ts';
import { worldIn } from '../../test/support.ts';
import { createDropLooks } from './drop-looks.ts';
import { randomDropStandIns, zoneFinds } from './loot-view.ts';

void test('the opening keeps its scripted finds and saves random drop models for the next map', (): void => {
  const content = loadContent();
  const opening: World = createWorld(content, { seed: 2, save: null, opening: true });
  const drops = createDropLooks();
  const model: Group = new Group();
  drops.remember([model]);
  assert.deepEqual(randomDropStandIns(opening, drops), []);
  assert.ok(zoneFinds(opening).length > 0);
  const hall: World = worldIn(content, 'hall_of_time', 1);
  const warmed = randomDropStandIns(hall, drops);
  assert.equal(warmed.length, 1);
  assert.notEqual(warmed[0], model);
  assert.deepEqual(randomDropStandIns(opening, drops), []);
});
