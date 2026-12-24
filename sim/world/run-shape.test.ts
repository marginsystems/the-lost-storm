import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { ReviveDelivery } from '../content/combat-types.ts';
import type { Content, MonsterDef } from '../content/types.ts';
import { modsNamed, withMods } from './elites.ts';
import { raiseFallen } from './revive.ts';
import type { RunShaping } from './run-state.ts';
import { shapingOf } from './run-state.ts';
import { SHAPE, shapeDefs } from './run-shape.ts';
import { spawnMonster } from './spawn.ts';
import { stepWorld } from './step.ts';
import type { MonsterState, World } from './types.ts';

const content: Content = loadContent();
const GROUND: string = 'under_hall';
const KIND: string = 'timekeeper_rank';
const LONG_FIGHT: number = 120;
const STEP: number = 0.1;
const RAISING: ReviveDelivery = { type: 'revive', range: 10, count: 1, lifeShare: 1, cost: 0, raises: 'any' };

function moddedKind(mod: string): MonsterDef {
  return withMods(must(content.monsters.get(KIND), KIND), modsNamed(content.monsterMods, [mod]));
}

function shapedAt(depth: number, def: MonsterDef): MonsterDef {
  const shaping: RunShaping = shapingOf(content, { zone: GROUND, depth, pins: [] });
  return must(shapeDefs(content, { ...shaping, mods: [] }, [def])[0], 'shaped');
}

function callerIn(world: World, def: MonsterDef): MonsterState {
  world.monsters = [];
  world.player.life = Infinity;
  const caller: MonsterState = spawnMonster(world, { ...def, damageMin: 0, damageMax: 0 }, 1, { x: world.player.pos.x + 2, z: world.player.pos.z }, { summonerId: null, scatter: 0, revived: false, level: 80 });
  caller.aggro = true;
  return caller;
}

function calledFor(world: World, caller: MonsterState): number {
  let called: number = 0;
  for (let time: number = 0; time < LONG_FIGHT; time += STEP) {
    stepWorld(world, [], STEP);
    called += world.monsters.filter((monster: MonsterState): boolean => monster.summonerId === caller.id).length;
    world.monsters = world.monsters.filter((monster: MonsterState): boolean => monster.summonerId !== caller.id);
  }
  return called;
}

function calledBy(def: MonsterDef): number {
  const world: World = worldIn(content, content.world.town, 3);
  return calledFor(world, callerIn(world, def));
}

void test('a caller in the Descent runs out of kin, and one on campaign ground does not', (): void => {
  const calling: MonsterDef = moddedKind('kincalling');
  assert.ok(calledBy(calling) > SHAPE.calls);
  assert.equal(calledBy(shapedAt(60, calling)), SHAPE.calls);
  assert.equal(calledBy(shapedAt(1, calling)), SHAPE.calls);
});

void test('a caller that is raised from the dead does not get its calls back', (): void => {
  const world: World = worldIn(content, content.world.town, 3);
  const caller: MonsterState = callerIn(world, shapedAt(60, moddedKind('kincalling')));
  assert.equal(calledFor(world, caller), SHAPE.calls);
  caller.alive = false;
  assert.equal(raiseFallen(world, caller.id, caller.def.faction, RAISING, caller.pos), 1);
  const raised: MonsterState = must(world.monsters.find((monster: MonsterState): boolean => monster.revived), 'raised');
  raised.aggro = true;
  assert.equal(calledFor(world, raised), 0);
});

void test('mending heals more in all at depth and yet a smaller share of the grown life', (): void => {
  const mending: MonsterDef = moddedKind('mending');
  assert.equal(shapedAt(1, mending).regen, mending.regen);
  let before: MonsterDef = shapedAt(1, mending);
  for (const depth of [10, 30, 60, 100]) {
    const now: MonsterDef = shapedAt(depth, mending);
    assert.ok(now.regen < before.regen, `share at ${depth}`);
    assert.ok(now.regen * now.life > before.regen * before.life, `healed at ${depth}`);
    before = now;
  }
});

void test('a monster that neither calls nor mends keeps both as they were', (): void => {
  const plain: MonsterDef = must(content.monsters.get(KIND), KIND);
  const shaped: MonsterDef = shapedAt(60, plain);
  assert.equal(shaped.summon, null);
  assert.equal(shaped.regen, 0);
});
