import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dummy, offset, shapeArena } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import type { SkillDef } from '../content/types.ts';
import { distance } from '../math.ts';
import { offenceOf } from './combat.ts';
import { huntPilot, ringSpot } from './minion-pilot.ts';
import type { MinionOrder, MinionState } from './minion-types.ts';
import { callMinions } from './minions.ts';
import type { World } from './types.ts';

function withShades(count: number): World {
  const world: World = shapeArena(['echo_company']);
  const skill: SkillDef = must(world.player.skills[0], 'Shadow Call');
  if (skill.delivery.type !== 'summon') throw new Error('Shadow Call calls no shades');
  callMinions(world, offenceOf(world.player), skill, { ...skill.delivery, count }, world.player.pos);
  return world;
}

function shade(world: World, index: number): MinionState {
  return must(world.minions[index], `shade ${index}`);
}

void test('with no foe in sight a shade walks to its own place behind the hero and waits there', (): void => {
  const world: World = withShades(2);
  const first: MinionState = shade(world, 0);
  const second: MinionState = shade(world, 1);
  assert.notDeepEqual(ringSpot(world.player, first.slot), ringSpot(world.player, second.slot));
  first.pos = offset(5, 5);
  assert.deepEqual(huntPilot(world, first), { type: 'move', to: ringSpot(world.player, first.slot), targetId: null });
  first.pos = ringSpot(world.player, first.slot);
  assert.equal(huntPilot(world, first).type, 'hold');
});

void test('a shade strikes a foe in reach, and closes on one out of reach', (): void => {
  const world: World = withShades(1);
  const target = dummy(world, offset(6, 0));
  const one: MinionState = shade(world, 0);
  one.pos = offset(2, 0);
  assert.deepEqual(huntPilot(world, one), { type: 'move', to: { x: target.pos.x, z: target.pos.z }, targetId: target.id });
  one.pos = { x: target.pos.x - one.def.reach * 0.5, z: target.pos.z };
  assert.deepEqual(huntPilot(world, one), { type: 'strike', targetId: target.id });
});

void test('shades spread over the foes near them rather than all piling on the nearest', (): void => {
  const world: World = withShades(2);
  const near = dummy(world, offset(4, 0));
  const farther = dummy(world, offset(0, 5));
  const first: MinionState = shade(world, 0);
  const second: MinionState = shade(world, 1);
  first.pos = offset(0, 0);
  second.pos = offset(0, 0);
  const one: MinionOrder = huntPilot(world, first);
  first.targetId = one.type === 'hold' ? null : one.targetId;
  const two: MinionOrder = huntPilot(world, second);
  assert.equal(first.targetId, near.id);
  assert.equal(two.type === 'hold' ? null : two.targetId, farther.id);
});

void test('a shade leaves alone a foe beyond its leash from the hero, however close the shade stands', (): void => {
  const world: World = withShades(1);
  const one: MinionState = shade(world, 0);
  world.player.pos = offset(-10, 0);
  const target = dummy(world, offset(one.def.leash - 9, 0));
  one.pos = { x: target.pos.x - 1, z: target.pos.z };
  assert.ok(distance(world.player.pos, target.pos) > one.def.leash);
  const order: MinionOrder = huntPilot(world, one);
  assert.notEqual(order.type, 'strike');
  assert.equal(order.type === 'move' ? order.targetId : null, null);
});

void test('a fading shade no longer counts against the foe it was hunting', (): void => {
  const world: World = withShades(2);
  const near = dummy(world, offset(4, 0));
  dummy(world, offset(0, 5));
  const fading: MinionState = shade(world, 0);
  const live: MinionState = shade(world, 1);
  fading.targetId = near.id;
  fading.timeLeft = 0;
  live.pos = offset(0, 0);
  const order: MinionOrder = huntPilot(world, live);
  assert.equal(order.type === 'hold' ? null : order.targetId, near.id);
});
