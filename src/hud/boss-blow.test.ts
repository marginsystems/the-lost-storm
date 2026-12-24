import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arena, place } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import { heavyRadius } from '../../sim/world/heavy-blow.ts';
import { startSkill } from '../../sim/world/skills.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import { readBlow } from './boss-blow.ts';

void test('the plate names the Reckoning, drains with it and tells the hero when it can no longer reach', (): void => {
  const world: World = arena(3, loadContent());
  const boss: MonsterState = place(world, 'timekeeper_gatekeeper', { x: 14, z: 14 });
  assert.equal(readBlow(world, boss), null);
  const skill = must(world.content.skills.get('reckoner_reckoning'), 'reckoning');
  startSkill(world, boss, skill, { x: 0, z: 1 });
  world.player.pos = { x: boss.pos.x + 2, z: boss.pos.z };
  assert.deepEqual(readBlow(world, boss), { name: 'The Reckoning', left: 1, reached: true });
  const action = must(boss.action, 'windup');
  action.timeLeft = action.windup / 2;
  world.player.pos = { x: boss.pos.x + must(heavyRadius(skill), 'ring') + 1, z: boss.pos.z };
  assert.deepEqual(readBlow(world, boss), { name: 'The Reckoning', left: 0.5, reached: false });
  action.phase = 'recovery';
  assert.equal(readBlow(world, boss), null);
  assert.equal(readBlow(world, null), null);
});
