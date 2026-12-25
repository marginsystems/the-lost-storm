import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fellWarden, idle, onFloor, STAIR_CONTENT, STAIR_GROUND, stairOf, wardensInRow } from '../../test/stair-support.ts';
import { must } from '../../test/support.ts';
import { distance } from '../math.ts';
import { isWalkable } from '../nav/grid.ts';
import { floorOf } from './descent-path.ts';
import { exitAllowed } from './exits.ts';
import { firstExitToward } from './map-marks.ts';
import { exitToward } from './objective.ts';
import { LADDER } from './run-state.ts';
import { takeStair } from './run-stair.ts';
import { stepWorld } from './step.ts';
import { STAIR_EXIT } from './stair-exit.ts';
import type { World, WorldEvent } from './types.ts';

function opened(events: readonly WorldEvent[]): Extract<WorldEvent, { readonly type: 'stair_opened' }> | undefined {
  return events.find((event: WorldEvent): event is Extract<WorldEvent, { readonly type: 'stair_opened' }> => event.type === 'stair_opened');
}

void test('every floor keeps a sealed stair on open ground at the back of its arena, and says why it is shut', (): void => {
  for (let seed: number = 1; seed <= 24; seed += 1) {
    const world: World = onFloor(60, seed);
    const floor = must(floorOf(world.zone), 'a floor');
    const stair = stairOf(world);
    assert.ok(isWalkable(world.grid, stair.x, stair.z), `seed ${seed}`);
    assert.ok(stair.z < floor.arena && Math.abs(stair.x - floor.middle) < stair.radius, `seed ${seed}`);
    assert.equal(exitAllowed(world, stair), false);
    if (seed === 1) assert.ok(stepWorld(world, [{ type: 'travel', exit: stair.id }], 1 / 60).some((event: WorldEvent): boolean => event.type === 'exit_locked' && event.hint === stair.lockedHint));
  }
});

void test('the seal sinks when the Warden falls in time, and the stair leads to another reached ground as deep as the pace has earned', (): void => {
  for (const [elapsed, deeper] of [[0, LADDER.maxSkip], [LADDER.fast, LADDER.quickSkip], [LADDER.quick, LADDER.steadySkip], [LADDER.steady, 1]] as const) {
    const world: World = onFloor(60);
    world.run.elapsed = elapsed;
    const event = must(opened(fellWarden(world)), 'an open stair');
    assert.equal(event.depth, 60 + deeper);
    assert.notEqual(event.zone, STAIR_GROUND);
    assert.ok(world.player.waypoints.includes(event.zone));
    assert.equal(exitAllowed(world, stairOf(world)), true);
  }
});

void test('the stair stays shut after a clear in overtime, and when no other ground is reached', (): void => {
  const late: World = onFloor(60);
  late.run.elapsed = LADDER.limit;
  assert.equal(opened(fellWarden(late)), undefined);
  assert.equal(exitAllowed(late, stairOf(late)), false);
  const alone: World = onFloor(60, 5, [STAIR_GROUND]);
  assert.equal(opened(fellWarden(alone)), undefined);
});

void test('walking onto the open stair starts the next floor at once: no price, a fresh clock, full life and a new trial', (): void => {
  const world: World = onFloor(60);
  world.run.elapsed = 300;
  const event = must(opened(fellWarden(world)), 'an open stair');
  const stair = stairOf(world);
  const gold: number = world.player.gold;
  world.player.pos = { x: stair.x, z: stair.z + STAIR_EXIT.radius + 1 };
  world.player.life = 1;
  world.ground = [];
  const events: WorldEvent[] = [...stepWorld(world, [{ type: 'travel', exit: stair.id }], 1 / 60)];
  events.push(...idle(world, 1.5));
  const set = must(events.find((entry: WorldEvent): entry is Extract<WorldEvent, { readonly type: 'run_set' }> => entry.type === 'run_set'), 'a new run');
  assert.deepEqual([set.zone, set.depth, set.price, set.pins], [event.zone, event.depth, 0, []]);
  assert.equal(world.zone.id, event.zone);
  assert.notEqual(floorOf(world.zone), undefined);
  assert.equal(world.run.active?.depth, event.depth);
  assert.ok((world.run.elapsed ?? LADDER.limit) < 2);
  assert.equal(world.player.life, world.player.maxLife);
  assert.equal(world.player.gold, gold);
  assert.equal(world.run.way, undefined);
  assert.equal(world.runTrial?.cleared, false);
  assert.equal(exitAllowed(world, stairOf(world)), false);
  assert.ok(distance(world.player.pos, world.zone.playerStart) < 4);
});

void test('at the last depth the stair leads to another floor of the last depth', (): void => {
  const last: number = STAIR_CONTENT.runTable.depths.max;
  const world: World = onFloor(last);
  assert.equal(must(opened(fellWarden(world)), 'an open stair').depth, last);
  takeStair(world);
  assert.equal(world.run.active?.depth, last);
});

void test('the stair is never the way to a quest', (): void => {
  const world: World = onFloor(60);
  fellWarden(world);
  const goals: readonly string[] = [...STAIR_CONTENT.zones.keys()].filter((id: string): boolean => id !== world.zone.id);
  assert.equal(firstExitToward(world, goals), null);
  assert.equal(exitToward(world, goals), null);
});

void test('the longest row is the record: more Wardens beat it, and as many Wardens only from deeper', (): void => {
  const world: World = onFloor(60);
  const first = must(opened(fellWarden(world)), 'an open stair');
  assert.deepEqual([first.row, first.record, world.run.longest], [1, true, { row: 1, depth: 60 }]);
  takeStair(world);
  const second = must(opened(fellWarden(world)), 'an open stair');
  assert.deepEqual([second.row, second.record, world.run.longest], [2, true, { row: 2, depth: 65 }]);
  const again: World = onFloor(60);
  again.run.longest = { row: 2, depth: 65 };
  assert.equal(must(opened(fellWarden(again)), 'an open stair').record, false);
  takeStair(again);
  assert.equal(must(opened(fellWarden(again)), 'an open stair').record, false);
  assert.deepEqual(again.run.longest, { row: 2, depth: 65 });
  const deeper: World = onFloor(70);
  deeper.run.longest = { row: 2, depth: 65 };
  assert.equal(must(opened(wardensInRow(deeper, 2)), 'an open stair').record, true);
  assert.deepEqual(deeper.run.longest, { row: 2, depth: 75 });
});
