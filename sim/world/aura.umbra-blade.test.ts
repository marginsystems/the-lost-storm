import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARENA_CONTENT, arena, place } from '../../test/arena-support.ts';
import { offset } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import { resolveSkill } from '../stats.ts';
import type { SkillDef } from '../content/types.ts';
import { placeArea } from './areas.ts';
import { exposedScale } from './aura.ts';
import { applyHit, offenceOf } from './combat.ts';
import type { MonsterState, World } from './types.ts';

function skill(id: string): SkillDef {
  return must(ARENA_CONTENT.skills.get(id), id);
}

function shadowed(weapon: string | null): { readonly world: World; readonly inside: MonsterState; readonly outside: MonsterState } {
  const world: World = arena(5);
  placeArea(world, offenceOf(world.player), skill('umbra'), offset(5, 0));
  world.player.wielding = weapon;
  return { world, inside: place(world, 'test_shambler', offset(5, 0)), outside: place(world, 'test_shambler', offset(0, 8)) };
}

function near(actual: number, expected: number): void {
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} against ${expected}`);
}

void test('a blade strikes a quarter harder inside an Umbra with every weapon skill, and no harder outside it', (): void => {
  const { world, inside, outside } = shadowed('blade');
  const whirl: SkillDef = resolveSkill(ARENA_CONTENT, skill('cleave'), ['whirling_cleave'], [], [], 'blade');
  assert.equal(whirl.form, 'cleave_whirl');
  for (const used of [skill('cleave'), whirl, skill('thunderhead'), skill('thunderclap')]) {
    near(exposedScale(world, world.player, inside, used), 1.25);
    assert.equal(exposedScale(world, world.player, outside, used), 1);
  }
  near(exposedScale(world, world.player, inside, skill('ghost_wave')), 1.2);
  assert.equal(exposedScale(world, world.player, inside, skill('storm_bolt')), 1);
});

void test('heavy weapons, crossbows, staves and bare hands strike inside an Umbra as they always did', (): void => {
  for (const weapon of ['heavy', 'crossbow', 'staff', null]) {
    const { world, inside } = shadowed(weapon);
    const main: SkillDef = resolveSkill(ARENA_CONTENT, skill('cleave'), [], [], [], weapon);
    for (const used of [main, skill('thunderhead'), skill('thunderclap')]) assert.equal(exposedScale(world, world.player, inside, used), 1, `${weapon} ${used.id}`);
    near(exposedScale(world, world.player, inside, skill('ghost_wave')), 1.2);
  }
});

void test('a weapon change inside the shadow counts from the next blow', (): void => {
  const { world, inside } = shadowed('blade');
  near(exposedScale(world, world.player, inside, skill('cleave')), 1.25);
  world.player.wielding = 'heavy';
  assert.equal(exposedScale(world, world.player, inside, skill('cleave')), 1);
});

function dealt(weapon: string): number {
  const { world, inside } = shadowed(weapon);
  inside.life = inside.maxLife = 1e6;
  applyHit(world, { ...offenceOf(world.player), damageMin: 1000, damageMax: 1000, critChance: 0 }, inside, skill('cleave'), { x: 1, z: 0 });
  return 1e6 - inside.life;
}

void test('the harder blow reaches the enemy it lands on', (): void => {
  near(dealt('blade') / dealt('heavy'), 1.25);
});
