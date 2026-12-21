import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { shapeArena, shapeSkill } from '../../test/shape-support.ts';
import { burnTicks, ignite, offenceOf } from './combat.ts';
import { stepBurns } from './burn.ts';
import type { PlayerState, World } from './types.ts';

function party(): { readonly world: World; readonly guest: PlayerState } {
  const world: World = shapeArena([]);
  const guest: PlayerState = { ...shapeArena([]).player, id: world.nextId, pos: { x: world.player.pos.x + 4, z: world.player.pos.z } };
  world.nextId += 1;
  world.heroes.push(guest);
  return { world, guest };
}

void test('a burn on a party guest ticks and ends, and the leader is stepped once', (): void => {
  const { world, guest } = party();
  const fire = shapeSkill('fire_burst');
  const ticks: number = burnTicks(fire);
  assert.ok(ticks > 0);
  ignite(world, offenceOf(world.player), guest, fire, 100);
  ignite(world, offenceOf(world.player), world.player, fire, 100);
  const leaderBurn = must(world.player.burn, 'leader burn');
  const guestLife: number = guest.life;
  const leaderLife: number = world.player.life;
  stepBurns(world, 0.001);
  assert.equal(leaderBurn.ticksLeft, ticks);
  for (let index: number = 0; index < 600; index += 1) stepBurns(world, 0.1);
  assert.equal(guest.burn, null);
  assert.equal(world.player.burn, null);
  assert.ok(guest.life < guestLife);
  assert.equal(guestLife - guest.life, leaderLife - world.player.life);
});
