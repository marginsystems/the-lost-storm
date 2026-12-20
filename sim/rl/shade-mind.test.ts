import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cast, damageTo, dummy, offset, run, shapeArena, SHAPE_DT } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import { distance } from '../math.ts';
import type { MinionOrder, MinionState } from '../world/minion-types.ts';
import type { MonsterState, World, WorldEvent } from '../world/types.ts';
import { SHADE_ACTIONS, SHADE_OBS, SHADE_RL, SHADE_SELF } from './shade-contract.ts';
import type { ShadeIntent, ShadeSight } from './shade-mind.ts';
import { intentOf, mindBrain, orderFor, seeShade, shadeBrain } from './shade-mind.ts';

const CALL: number = 0;
const GUARD: number = 0;
const FIRST_FOE: number = 1;

function called(): World {
  const world: World = shapeArena(['echo_company']);
  world.player.cooldowns = {};
  world.player.mana = world.player.stats.maxMana;
  world.minionBrain = (): MinionOrder => ({ type: 'hold', facing: null });
  cast(world, CALL, offset(4, 0));
  for (let waited: number = 0; waited < 2 && world.minions.length === 0; waited += SHAPE_DT) run(world, SHAPE_DT);
  run(world, 0.6);
  return world;
}

function first(world: World): MinionState {
  return must(world.minions[0], 'a shade');
}

void test('a shade sees itself, its hero and the foes near it, and may engage only a foe it sees', (): void => {
  const world: World = called();
  const foe: MonsterState = dummy(world, offset(6, 0));
  const sight: ShadeSight = seeShade(world, first(world));
  assert.equal(sight.obs.length, SHADE_OBS);
  assert.equal(sight.mask.length, SHADE_ACTIONS);
  assert.equal(sight.mask[GUARD], 1);
  assert.equal(sight.foes[0], foe);
  assert.equal(sight.mask[FIRST_FOE], 1);
  assert.equal(sight.mask[FIRST_FOE + 1], 0);
  assert.equal(sight.obs[SHADE_SELF.length], 1);
  assert.deepEqual(intentOf(first(world), sight, FIRST_FOE + 1), { type: 'guard' });
  assert.deepEqual(intentOf(first(world), sight, FIRST_FOE), { type: 'engage', targetId: foe.id });
});

void test('engaging walks to the foe and strikes once it is in reach; a dead foe sends the shade back to guard', (): void => {
  const world: World = called();
  const shade: MinionState = first(world);
  const foe: MonsterState = dummy(world, offset(9, 0));
  const engage: ShadeIntent = { type: 'engage', targetId: foe.id };
  assert.equal(orderFor(world, shade, engage).type, 'move');
  shade.pos = { x: foe.pos.x - shade.def.reach, z: foe.pos.z };
  assert.deepEqual(orderFor(world, shade, engage), { type: 'strike', targetId: foe.id });
  foe.alive = false;
  assert.notEqual(orderFor(world, shade, engage).type, 'strike');
});

void test('a step moves the shade to a spot one step away and holds it there', (): void => {
  const world: World = called();
  const shade: MinionState = first(world);
  const to = { x: shade.pos.x + SHADE_RL.stepLength, z: shade.pos.z };
  assert.deepEqual(orderFor(world, shade, { type: 'step', to }), { type: 'move', to, targetId: null });
  assert.deepEqual(orderFor(world, shade, { type: 'step', to: shade.pos }), { type: 'hold', facing: null });
});

void test('the minds the trainer writes steer the shades into the foe they name', (): void => {
  const world: World = called();
  const foe: MonsterState = dummy(world, offset(6, 0));
  const mind: Map<number, ShadeIntent> = new Map<number, ShadeIntent>(world.minions.map((minion: MinionState): [number, ShadeIntent] => [minion.id, { type: 'engage', targetId: foe.id }]));
  world.minionBrain = mindBrain(mind);
  const events: WorldEvent[] = run(world, 2);
  assert.ok(damageTo(events, foe.id).length > 0);
});

void test('a model brain thinks once per decision for each shade and holds its choice between', (): void => {
  const world: World = called();
  const foe: MonsterState = dummy(world, offset(6, 0));
  let thoughts: number = 0;
  world.minionBrain = shadeBrain((): number => {
    thoughts += 1;
    return FIRST_FOE;
  });
  const seconds: number = 1;
  run(world, seconds);
  const decisions: number = Math.ceil(seconds / (SHADE_RL.decideTicks * SHADE_RL.tick)) + 1;
  assert.ok(thoughts > 0 && thoughts <= world.minions.length * decisions);
  assert.ok(world.minions.every((minion: MinionState): boolean => minion.targetId === foe.id || distance(minion.pos, foe.pos) < SHADE_RL.sight));
});
