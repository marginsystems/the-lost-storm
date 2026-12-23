import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import { stepWorld } from '../../sim/world/step.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import { must, worldIn } from '../../test/support.ts';
import { createKneelers, kneels, type Kneelers } from './monster-kneel.ts';

const DT: number = 1 / 60;
const SPAWNED: number = 90;
const FIRST: string = 'unfinished_taker';

void test('in the real Hall of Time the first enemy and every other that should kneel is still on its knees once the zone has spawned', (): void => {
  const world: World = worldIn(loadContent(), 'hall_of_time', 1);
  const kneelers: Kneelers = createKneelers();
  const down: Set<number> = new Set<number>();
  const ready: readonly MonsterState[] = world.monsters.filter((monster: MonsterState): boolean => kneels(world, monster));
  assert.ok(ready.length > 0);
  assert.ok(ready.some((monster: MonsterState): boolean => monster.spawnTime > 0));
  for (let frame: number = 0; frame < SPAWNED; frame += 1) {
    down.clear();
    for (const monster of world.monsters) if (kneelers.poseOf(world, monster, DT) !== null) down.add(monster.id);
    stepWorld(world, [], DT);
  }
  for (const monster of ready) assert.ok(down.has(monster.id), `${monster.def.id} ${monster.id} stood up while it spawned`);
  assert.equal(must(ready[0], 'first enemy').def.id, FIRST);
});
