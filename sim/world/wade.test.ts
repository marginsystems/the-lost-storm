import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARENA_CENTRE, ARENA_CONTENT, arena, place } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import type { SkillDef } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import { distance } from '../math.ts';
import { placeArea } from './areas.ts';
import { offenceOf } from './combat.ts';
import { stepWorld } from './step.ts';
import type { MonsterState, World } from './types.ts';
import { wadeOf, wadePace } from './wade.ts';

const WADE_TEST = { slow: 0.4, radius: 5, duration: 8, step: 1 / 30, walk: 0.6, away: 9 } as const;

const squall: SkillDef = must(ARENA_CONTENT.skills.get('squall'), 'squall');

function pool(slow: number | null, duration: number = WADE_TEST.duration): SkillDef {
  if (squall.delivery.type !== 'area') throw new Error('squall is an area');
  const delivery = { ...squall.delivery, radius: WADE_TEST.radius, duration, pulse: 0, pull: 0, slow: 1, stoke: null };
  return { ...squall, id: 'test_pool', delivery: slow === null ? delivery : { ...delivery, wade: { slow } }, damage: { ...squall.damage, weaponPercent: 0, flatMin: 0, flatMax: 0 } };
}

function wading(slow: number | null): { world: World; near: MonsterState; far: MonsterState } {
  const world: World = arena(5);
  const near: MonsterState = place(world, 'test_shambler', { x: ARENA_CENTRE.x + WADE_TEST.away, z: ARENA_CENTRE.z });
  const far: MonsterState = place(world, 'test_shambler', { x: ARENA_CENTRE.x, z: ARENA_CENTRE.z + WADE_TEST.away });
  placeArea(world, offenceOf(world.player), pool(slow), near.pos);
  return { world, near, far };
}

function walked(world: World, monster: MonsterState, seconds: number): number {
  const from: Vec2 = { x: monster.pos.x, z: monster.pos.z };
  for (let time: number = 0; time < seconds; time += WADE_TEST.step) stepWorld(world, [], WADE_TEST.step);
  return distance(from, monster.pos);
}

void test('an enemy standing in water it can wade through walks that share slower, one outside or on the caster side walks at full pace', (): void => {
  const { world, near, far } = wading(WADE_TEST.slow);
  assert.ok(Math.abs(wadePace(world, near) - (1 - WADE_TEST.slow)) < 1e-9);
  assert.equal(wadePace(world, far), 1);
  assert.equal(wadePace(world, world.player), 1);
  assert.equal(wadeOf(wading(null).world, wading(null).near), null);
  assert.equal(wadePace(wading(null).world, wading(null).near), 1);
});

void test('an enemy wading covers less ground than the same enemy on dry ground', (): void => {
  const wet = wading(WADE_TEST.slow);
  const dry = wading(null);
  const slowed: number = walked(wet.world, wet.near, WADE_TEST.walk);
  const free: number = walked(dry.world, dry.near, WADE_TEST.walk);
  assert.ok(free > 0);
  assert.ok(Math.abs(slowed / free - (1 - WADE_TEST.slow)) < 0.05, `waded ${slowed} against ${free}`);
});

void test('the slow lifts the moment the water ends', (): void => {
  const world: World = arena(5);
  const near: MonsterState = place(world, 'test_shambler', { x: ARENA_CENTRE.x + WADE_TEST.away, z: ARENA_CENTRE.z });
  placeArea(world, offenceOf(world.player), pool(WADE_TEST.slow, WADE_TEST.walk), near.pos);
  assert.ok(wadePace(world, near) < 1);
  stepWorld(world, [], WADE_TEST.walk + WADE_TEST.step);
  assert.equal(world.areas.length, 0);
  assert.equal(wadePace(world, near), 1);
});

void test('Undertow and the Rip Current are water an enemy wades through', (): void => {
  for (const id of ['downdraught', 'riptide_wake']) {
    const delivery = must(ARENA_CONTENT.skills.get(id), id).delivery;
    assert.ok(delivery.type === 'area' && delivery.wade !== undefined && delivery.wade.slow > 0, id);
  }
});
