import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DT, run, standAt } from '../../test/moment-support.ts';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import { distance } from '../math.ts';
import type { Vec2 } from '../math.ts';
import { echoMonsters, forceStrike, MOMENTS, restEchoes, strayedFromFight } from './moments.ts';
import { stepWorld } from './step.ts';
import type { MomentState, MonsterState, World } from './types.ts';

const CONTENT: Content = loadContent();
const CENTRE: Vec2 = { x: 38, z: 30 };
const EVERYTHING: number = 1e9;
const HURT: number = 0.5;

interface Fight {
  readonly world: World;
  readonly moment: MomentState;
}

function firstFight(cleared: boolean): Fight {
  const world: World = worldIn(CONTENT, 'hall_of_time', 4);
  world.monsters = [];
  world.player.invulnerable = EVERYTHING;
  if (cleared) world.player.flags['first_moment'] = 'cleared';
  const moment: MomentState = must(forceStrike(world, CENTRE, 'first_fire'), 'the first fight');
  run(world, CONTENT.moments.telegraph + DT);
  standAt(world, { x: CENTRE.x + 3, z: CENTRE.z });
  for (let tick: number = 0; tick < 120 && moment.phase === 'dormant'; tick += 1) stepWorld(world, [], DT);
  assert.equal(moment.phase, 'awake');
  return { world, moment };
}

function stepOut({ world, moment }: Fight, share: number): void {
  standAt(world, { x: moment.pos.x + moment.def.radius * share, z: moment.pos.z });
}

function foes({ world, moment }: Fight): readonly MonsterState[] {
  return echoMonsters(world, moment).filter((monster: MonsterState): boolean => monster.alive);
}

void test('stepping out of the first fight keeps it standing, with every hurt foe as hurt as it was', (): void => {
  const fight: Fight = firstFight(false);
  const hurt: MonsterState = must(foes(fight)[0], 'a foe');
  hurt.life = hurt.life * HURT;
  const life: number = hurt.life;
  const count: number = foes(fight).length;
  stepOut(fight, 1.4);
  run(fight.world, MOMENTS.strayLimit - 2);
  assert.equal(fight.moment.phase, 'awake');
  assert.equal(strayedFromFight(fight.world), true);
  assert.equal(foes(fight).length, count);
  assert.equal(hurt.life, life);
  stepOut(fight, 0.5);
  run(fight.world, DT * 2);
  assert.equal(strayedFromFight(fight.world), false);
  assert.equal(fight.moment.phase, 'awake');
  assert.equal(hurt.life, life);
});

void test('every return starts the wait again', (): void => {
  const fight: Fight = firstFight(false);
  stepOut(fight, 1.4);
  run(fight.world, MOMENTS.strayLimit - 2);
  stepOut(fight, 0.5);
  run(fight.world, DT * 2);
  stepOut(fight, 1.4);
  run(fight.world, MOMENTS.strayLimit - 2);
  assert.equal(fight.moment.phase, 'awake');
  run(fight.world, 3);
  assert.equal(fight.moment.outcome, 'left');
});

void test('walking well away ends the first fight at once, so a new one can strike beside the hero', (): void => {
  const fight: Fight = firstFight(false);
  stepOut(fight, MOMENTS.strayReach + 0.2);
  run(fight.world, DT * 2);
  assert.equal(fight.moment.outcome, 'left');
  assert.equal(strayedFromFight(fight.world), false);
});

void test('the foes of a waiting fight stay inside their circle', (): void => {
  const fight: Fight = firstFight(false);
  for (const share of [1.4, MOMENTS.strayReach - 0.1]) {
    stepOut(fight, share);
    for (let tick: number = 0; tick < 360; tick += 1) {
      run(fight.world, DT);
      for (const foe of foes(fight)) assert.ok(distance(foe.pos, fight.moment.pos) <= fight.moment.def.radius, `a foe stands ${distance(foe.pos, fight.moment.pos).toFixed(2)} m out`);
    }
    stepOut(fight, 0.5);
    run(fight.world, DT);
  }
  assert.equal(fight.moment.phase, 'awake');
});

void test('a hero who falls and rises elsewhere has not walked out, and his fight waits as before', (): void => {
  const fight: Fight = firstFight(false);
  restEchoes(fight.world);
  stepOut(fight, MOMENTS.strayReach + 1);
  run(fight.world, MOMENTS.strayLimit + 2);
  assert.equal(strayedFromFight(fight.world), false);
  assert.equal(fight.moment.phase, 'awake');
});

void test('a hero who walks out while a scene holds the fight has walked out once the scene lets go', (): void => {
  const fight: Fight = firstFight(false);
  const { world, moment } = fight;
  world.scene = { def: must(world.zone.scenes[0], 'the Hall scene'), phase: 'fight', momentId: moment.id, elapsed: 0, missed: 0, wardId: null, npcId: null, placement: null };
  stepOut(fight, 1.4);
  run(world, DT * 2);
  assert.equal(strayedFromFight(world), false);
  assert.equal(moment.phase, 'awake');
  world.scene = null;
  world.npcs = [];
  run(world, DT * 2);
  assert.equal(strayedFromFight(world), true);
  run(world, MOMENTS.strayLimit);
  assert.equal(moment.outcome, 'left');
});

void test('after the first one, a fight still ends the moment the hero walks out', (): void => {
  const fight: Fight = firstFight(true);
  stepOut(fight, 1.1);
  run(fight.world, DT * 2);
  assert.equal(fight.moment.outcome, 'left');
});
