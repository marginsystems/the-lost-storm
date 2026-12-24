import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARENA_CONTENT, arena, place } from '../../test/arena-support.ts';
import { offset, run } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import type { SkillDef } from '../content/types.ts';
import { placeArea } from './areas.ts';
import { applyHit, offenceOf } from './combat.ts';
import { kindledBurn } from './kindled-burn.ts';
import type { AreaState, MonsterState, World } from './types.ts';

const LIFE = 1e6;
const BLOW = 1000;

interface Hearth {
  readonly world: World;
  readonly fire: AreaState;
  readonly inside: MonsterState;
  readonly outside: MonsterState;
}

function skill(id: string): SkillDef {
  return must(ARENA_CONTENT.skills.get(id), id);
}

function sturdy(world: World, x: number): MonsterState {
  const monster: MonsterState = place(world, 'test_shambler', offset(x, 0));
  monster.life = monster.maxLife = LIFE;
  return monster;
}

function hearth(weapon: string | null): Hearth {
  const world: World = arena(5);
  const fire: AreaState = must(placeArea(world, offenceOf(world.player), skill('banked_fire'), offset(0, 0)), 'fire');
  world.player.wielding = weapon;
  return { world, fire, inside: sturdy(world, 2), outside: sturdy(world, 9) };
}

function strike(world: World, target: MonsterState, id: string): void {
  applyHit(world, { ...offenceOf(world.player), damageMin: BLOW, damageMax: BLOW, critChance: 0 }, target, skill(id), { x: 1, z: 0 });
}

void test('a blade sets an enemy inside Banked Fire alight for a quarter of each main attack a tick, with the look and the length of the fire', (): void => {
  for (const id of ['cleave', 'cleave_whirl', 'cleave_millwheel', 'storm_bolt']) {
    const { world, inside, outside } = hearth('blade');
    const before: number = inside.life;
    strike(world, inside, id);
    const burn = must(inside.burn, id);
    assert.equal(burn.source, 'banked_fire');
    assert.equal(burn.perTick, Math.round((before - inside.life) * 0.25));
    assert.equal(burn.ticksLeft, 4);
    strike(world, outside, id);
    assert.notEqual(outside.burn?.source, 'banked_fire');
  }
});

void test('the burn grows with the fire, up to twice as strong', (): void => {
  const { world, fire, inside } = hearth('blade');
  const share = (pulses: number): number => {
    fire.pulses = pulses;
    return must(must(kindledBurn(world, world.player, inside, skill('cleave')), 'fire').burn, 'burn').share;
  };
  assert.deepEqual([0, 1, 3, 5, 9].map((pulses: number): number => Math.round(share(pulses) * 100) / 100), [0.25, 0.3, 0.4, 0.5, 0.5]);
});

void test('other weapons, other skills and other strikers leave no such burn', (): void => {
  for (const weapon of ['heavy', 'crossbow', 'staff', null]) {
    const { world, inside } = hearth(weapon);
    assert.equal(kindledBurn(world, world.player, inside, skill('cleave')), null, String(weapon));
    strike(world, inside, 'cleave');
    assert.equal(inside.burn, null);
  }
  const { world, inside, outside } = hearth('blade');
  for (const id of ['thunderhead', 'thunderclap', 'forkline']) assert.equal(kindledBurn(world, world.player, inside, skill(id)), null, id);
  assert.equal(kindledBurn(world, outside, inside, skill('cleave')), null);
  assert.equal(kindledBurn(world, null, inside, skill('cleave')), null);
});

void test('one enemy carries one burn: the strongest blow holds and a weaker one does not add to it', (): void => {
  const { world, inside } = hearth('blade');
  strike(world, inside, 'cleave');
  const strong: number = must(inside.burn, 'burn').perTick;
  applyHit(world, { ...offenceOf(world.player), damageMin: BLOW / 4, damageMax: BLOW / 4, critChance: 0 }, inside, skill('cleave'), { x: 1, z: 0 });
  assert.equal(must(inside.burn, 'burn').perTick, strong);
});

void test('a Thunderhead leaves the burn of the main attack as strong as it was', (): void => {
  const { world, inside } = hearth('blade');
  strike(world, inside, 'cleave');
  const held: number = must(inside.burn, 'burn').perTick;
  strike(world, inside, 'thunderhead');
  assert.equal(must(inside.burn, 'burn').perTick, held);
});

void test('the burn goes out with the fire', (): void => {
  const { world, inside } = hearth('blade');
  run(world, 7);
  assert.equal(world.areas.length, 0);
  strike(world, inside, 'cleave');
  assert.equal(inside.burn, null);
});
