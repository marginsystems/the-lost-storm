import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARENA_CENTRE, arena, place } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import { isSolid } from '../nav/grid.ts';
import { stepProjectiles } from './skills.ts';
import type { MonsterState, World, WorldEvent } from './types.ts';

const DT: number = 1 / 60;
const LONGEST: number = 240;

type ShotEnd = Extract<WorldEvent, { type: 'projectile_end' }>;

function shotAtHero(world: World, archer: MonsterState): ShotEnd {
  const skill = must(world.content.skills.get('mender_needle'), 'mender_needle');
  assert.equal(skill.delivery.type, 'projectile');
  world.projectiles = [{ id: 900, ownerId: archer.id, from: { ...archer.pos }, team: 'monster', faction: archer.def.faction, skill, damageMin: 1, damageMax: 1, damagePercent: 1, critChance: 0, critMultiplier: 1.5, pos: { ...archer.pos }, direction: { x: 1, z: 0 }, distanceLeft: 40, pierceLeft: 0, hitIds: [], echo: false }];
  world.events = [];
  for (let step: number = 0; step < LONGEST && world.projectiles.length > 0; step += 1) stepProjectiles(world, DT);
  return must(world.events.find((event: WorldEvent): event is ShotEnd => event.type === 'projectile_end'), 'the shot ended');
}

function facingArcher(): { readonly world: World; readonly archer: MonsterState } {
  const world: World = arena(3);
  const archer: MonsterState = place(world, 'test_shambler', { x: ARENA_CENTRE.x - 5, z: ARENA_CENTRE.z });
  world.player.pos = { x: archer.pos.x + 5, z: archer.pos.z };
  return { world, archer };
}

void test('a shot that ends in a body it hurts says so', (): void => {
  const { world, archer } = facingArcher();
  const end: ShotEnd = shotAtHero(world, archer);
  assert.equal(end.hit, true);
  assert.equal(end.hurt, true);
  assert.ok(world.events.some((event: WorldEvent): boolean => event.type === 'damage' && event.targetId === world.player.id));
});

void test('a shot that ends on a hero in the middle of a dodge hits without hurting', (): void => {
  const { world, archer } = facingArcher();
  world.player.invulnerable = 10;
  const end: ShotEnd = shotAtHero(world, archer);
  assert.equal(end.hit, true);
  assert.equal(end.hurt, false);
  assert.ok(!world.events.some((event: WorldEvent): boolean => event.type === 'damage'));
});

void test('a shot that ends on a wall hurts nobody', (): void => {
  const { world, archer } = facingArcher();
  world.player.pos = { x: archer.pos.x, z: archer.pos.z + 6 };
  const end: ShotEnd = shotAtHero(world, archer);
  assert.ok(isSolid(world.grid, end.pos.x, end.pos.z));
  assert.equal(end.hit, true);
  assert.notEqual(end.hurt, true);
});
