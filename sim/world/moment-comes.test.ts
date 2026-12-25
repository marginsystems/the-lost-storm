import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DT, run, standAt } from '../../test/moment-support.ts';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { MomentField } from '../content/moment-types.ts';
import type { Content } from '../content/types.ts';
import { distance } from '../math.ts';
import type { Vec2 } from '../math.ts';
import { heldIn } from './bubble.ts';
import { COMES, isLoose, looseReach } from './moment-comes.ts';
import { echoMonsters, forceStrike, insideAwakeMoment, MOMENTS, nearestFight, nearRing, restEchoes, strayedFromFight } from './moments.ts';
import { stepWorld } from './step.ts';
import type { MomentState, MonsterState, World } from './types.ts';

const CONTENT: Content = loadContent();
const ARRIVAL: Vec2 = { x: 8, z: 30 };
const FIRST_STEPS: readonly Vec2[] = [{ x: 4, z: 28 }, { x: 7, z: 28 }, { x: 7, z: 32 }, { x: 10, z: 24 }];
const ROAD: Vec2 = { x: 50, z: 30 };
const FAR_OFF: number = 26;
const CROSSING: number = 2;
const EVERYTHING: number = 1e9;

interface Waiting {
  readonly world: World;
  readonly moment: MomentState;
}

function struckAt(spot: Vec2, seed: number = 3): Waiting {
  const world: World = worldIn(CONTENT, 'hall_of_time', seed);
  world.monsters = [];
  world.player.invulnerable = EVERYTHING;
  standAt(world, spot);
  const field: MomentField = must(world.zone.moments, 'the Hall moment field');
  run(world, field.grace + DT * 2);
  const moment: MomentState = must(nearestFight(world), 'the first strike');
  run(world, CONTENT.moments.telegraph + DT);
  assert.equal(moment.phase, 'dormant');
  return { world, moment };
}

function awakeBeside(): Waiting {
  const waiting: Waiting = struckAt(ARRIVAL);
  run(waiting.world, COMES.stands + DT * 2);
  assert.equal(waiting.moment.phase, 'awake');
  return waiting;
}

function foes({ world, moment }: Waiting): readonly MonsterState[] {
  return echoMonsters(world, moment).filter((monster: MonsterState): boolean => monster.alive);
}

function nearestFoe(waiting: Waiting): number {
  return Math.min(...foes(waiting).map((foe: MonsterState): number => distance(foe.pos, waiting.world.player.pos)));
}

function awayFrom({ world, moment }: Waiting, reach: number): Vec2 {
  const gap: number = distance(world.player.pos, moment.pos);
  return { x: moment.pos.x + ((world.player.pos.x - moment.pos.x) / gap) * reach, z: moment.pos.z + ((world.player.pos.z - moment.pos.z) / gap) * reach };
}

void test('the first fight comes to a hero who stands still outside its circle', (): void => {
  const waiting: Waiting = struckAt(ARRIVAL);
  const { world, moment } = waiting;
  assert.ok(distance(world.player.pos, moment.pos) > moment.def.radius);
  run(world, COMES.stands - DT * 6);
  assert.equal(moment.phase, 'dormant');
  run(world, DT * 10);
  assert.equal(moment.phase, 'awake');
  assert.equal(isLoose(moment), true);
  world.player.invulnerable = 0;
  const life: number = world.player.life;
  let closest: number = Infinity;
  for (let tick: number = 0; tick < 300; tick += 1) {
    run(world, DT);
    closest = Math.min(closest, nearestFoe(waiting));
  }
  assert.ok(closest < 3, `the nearest foe came to ${closest.toFixed(1)} m`);
  assert.ok(foes(waiting).some((foe: MonsterState): boolean => distance(foe.pos, moment.pos) > moment.def.radius));
  assert.ok(world.player.life < life);
});

void test('a step starts the wait again, and a hero who lingers near the circle still gets his fight', (): void => {
  const waiting: Waiting = struckAt(ARRIVAL);
  const { world, moment } = waiting;
  let woke: number | null = null;
  for (let step: number = 0; woke === null && step < 20; step += 1) {
    stepWorld(world, [{ type: 'move', held: false, dest: { x: ARRIVAL.x, z: ARRIVAL.z + (step % 2 === 0 ? 1.5 : 0) } }], DT);
    for (let tick: number = 0; woke === null && tick < (COMES.stands - 2) / DT; tick += 1) {
      const waited: number = moment.phaseTime;
      run(world, DT);
      if (foes(waiting).length > 0) woke = waited;
    }
  }
  assert.ok(Math.abs(must(woke, 'the time it woke') - COMES.lingers) < DT * 4);
});

void test('only an unbroken stay near the circle counts as lingering', (): void => {
  const { world, moment } = struckAt(ARRIVAL);
  const near: Vec2 = { ...world.player.pos };
  const beyond: number = moment.def.radius * COMES.reach + 1;
  const away: Vec2 = awayFrom({ world, moment }, beyond);
  moment.closest = beyond;
  const pace = (spot: Vec2, seconds: number): void => {
    for (let tick: number = 0; tick < seconds / DT; tick += 1) {
      world.player.pos = { ...spot };
      moment.stood = 0;
      moment.closest = beyond;
      run(world, DT);
    }
  };
  pace(away, COMES.lingers + 1);
  assert.equal(moment.phase, 'dormant');
  pace(near, COMES.lingers - 1);
  pace(away, 1);
  pace(near, 2);
  assert.equal(moment.phase, 'dormant');
  pace(near, COMES.lingers);
  assert.equal(moment.phase, 'awake');
});

void test('a fight that came to the hero never holds him and never tells him to stay in its circle', (): void => {
  const waiting: Waiting = awakeBeside();
  const { world, moment } = waiting;
  for (const share of [0.5, 1.5, COMES.follows - 0.2]) {
    standAt(world, awayFrom(waiting, moment.def.radius * share));
    run(world, DT * 2);
    assert.equal(heldIn(world, world.player.pos), null);
    assert.equal(insideAwakeMoment(world), false);
    assert.equal(strayedFromFight(world), false);
    assert.equal(moment.phase, 'awake');
  }
});

void test('its foes follow the hero only so far, and a hero who runs from it gets a new strike beside him', (): void => {
  const waiting: Waiting = awakeBeside();
  const { world, moment } = waiting;
  standAt(world, { x: 26, z: 30 });
  for (let tick: number = 0; tick < 240; tick += 1) {
    run(world, DT);
    for (const foe of foes(waiting)) assert.ok(distance(foe.pos, moment.pos) <= looseReach(moment));
  }
  assert.equal(moment.phase, 'awake');
  standAt(world, { x: moment.pos.x + looseReach(moment) + 1, z: 30 });
  run(world, DT * 2);
  assert.equal(moment.outcome, 'left');
  run(world, CONTENT.moments.comeback + MOMENTS.retry + DT * 4);
  const next: MomentState = must(nearestFight(world), 'the next strike');
  assert.notEqual(next.id, moment.id);
});

void test('a hero who turns his back on the waiting circle is struck again where he is', (): void => {
  const { world, moment } = struckAt(ARRIVAL);
  standAt(world, { x: 34, z: 30 });
  run(world, DT * 2);
  assert.equal(moment.outcome, 'faded');
  run(world, CONTENT.moments.comeback + MOMENTS.retry + DT * 4);
  const next: MomentState = must(nearestFight(world), 'the next strike');
  assert.ok(distance(next.pos, world.player.pos) < distance(moment.pos, world.player.pos));
});

void test('a retreat that began while the lightning was still gathering counts from where the hero stood', (): void => {
  const world: World = worldIn(CONTENT, 'hall_of_time', 3);
  world.monsters = [];
  world.player.invulnerable = EVERYTHING;
  standAt(world, { x: 34, z: ROAD.z });
  const moment: MomentState = must(forceStrike(world, { x: 44, z: ROAD.z }, 'first_fire'), 'a strike');
  standAt(world, { x: 44 - moment.def.radius * COMES.reach - 1, z: ROAD.z });
  run(world, CONTENT.moments.telegraph + DT * 4);
  assert.equal(moment.outcome, 'faded');
});

void test('a hero who came close while the lightning was gathering and turned back has left it behind', (): void => {
  const world: World = worldIn(CONTENT, 'hall_of_time', 3);
  world.monsters = [];
  world.player.invulnerable = EVERYTHING;
  const far: Vec2 = { x: 44, z: ROAD.z };
  const moment: MomentState = must(forceStrike(world, far, 'first_fire'), 'a strike');
  const beyond: number = moment.def.radius * COMES.reach + 1;
  standAt(world, { x: far.x - beyond, z: ROAD.z });
  run(world, DT);
  standAt(world, { x: far.x - beyond + COMES.turnsBack, z: ROAD.z });
  run(world, DT);
  standAt(world, { x: far.x - beyond, z: ROAD.z });
  run(world, CONTENT.moments.telegraph + DT * 4);
  assert.equal(moment.outcome, 'faded');
});

void test('after a fall far from the circle the foes come again to a hero who stands still, and may reach him', (): void => {
  const { world, moment } = awakeBeside();
  restEchoes(world);
  const far: Vec2 = { x: 44, z: ROAD.z };
  assert.ok(distance(far, moment.pos) > moment.def.radius * COMES.follows);
  standAt(world, far);
  run(world, COMES.stands + DT * 4);
  assert.equal(isLoose(moment), true);
  assert.ok(looseReach(moment) >= distance(far, moment.pos) + COMES.turnsBack);
  assert.equal(moment.phase, 'awake');
});

void test('after a fall the fight waits in its circle, then comes again to a hero who stands still', (): void => {
  const { world, moment } = awakeBeside();
  restEchoes(world);
  standAt(world, ARRIVAL);
  assert.equal(isLoose(moment), false);
  run(world, COMES.stands - DT * 6);
  assert.equal(isLoose(moment), false);
  run(world, DT * 10);
  assert.equal(isLoose(moment), true);
  assert.equal(moment.phase, 'awake');
});

void test('once the first fight is won no circle ever comes to the hero', (): void => {
  const { world, moment } = struckAt(ARRIVAL);
  world.player.flags['first_moment'] = 'cleared';
  run(world, COMES.lingers + 2);
  assert.equal(moment.phase, 'dormant');
});

void test('a strike that fell far off still comes to a hero who stands still', (): void => {
  const world: World = worldIn(CONTENT, 'hall_of_time', 3);
  world.monsters = [];
  world.player.invulnerable = EVERYTHING;
  standAt(world, { x: ROAD.x - FAR_OFF, z: ROAD.z });
  const moment: MomentState = must(forceStrike(world, ROAD, 'first_fire'), 'a far strike');
  run(world, CONTENT.moments.telegraph + COMES.stands + DT * 4);
  assert.equal(isLoose(moment), true);
  run(world, FAR_OFF / CROSSING);
  assert.equal(moment.phase, 'awake');
  const gap: number = nearestFoe({ world, moment });
  assert.ok(gap < 9, `the nearest foe came to ${gap.toFixed(1)} m`);
});

void test('a few steps from the arrival do not send the first strike across the Hall', (): void => {
  for (const spot of FIRST_STEPS) {
    const { world, moment } = struckAt(spot);
    const field: MomentField = must(world.zone.moments, 'the Hall moment field');
    const widest: number = nearRing(must(field.near, 'nearby strike settings'), MOMENTS.nearRings - 1).max;
    assert.ok(distance(spot, moment.pos) <= widest, `from (${spot.x}, ${spot.z}) it fell ${distance(spot, moment.pos).toFixed(1)} m away`);
  }
});
