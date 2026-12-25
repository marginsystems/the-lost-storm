import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fellWarden, idle, onFloor, STAIR_CONTENT, wardensInRow } from '../../test/stair-support.ts';
import { must } from '../../test/support.ts';
import { kill } from './combat.ts';
import { goThrough, openPortal, portalEndHere } from './portal.ts';
import { hoardGain } from './run-hoard.ts';
import type { HoardGain } from './run-hoard.ts';
import { LADDER } from './run-state.ts';
import { takeStair } from './run-stair.ts';
import type { World, WorldEvent } from './types.ts';
import { enterZone, townZone } from './zones.ts';

const stair = must(STAIR_CONTENT.runTable.stair, 'a stair');

function lost(events: readonly WorldEvent[]): Extract<WorldEvent, { readonly type: 'hoard_lost' }> | undefined {
  return events.find((event: WorldEvent): event is Extract<WorldEvent, { readonly type: 'hoard_lost' }> => event.type === 'hoard_lost');
}

void test('the first Warden adds nothing, each one after it adds more than the last until the steps end, and the deep ones count twice', (): void => {
  const shallow: number = stair.deepFrom - 1;
  assert.deepEqual(hoardGain(stair, 1, shallow, 1000), { gold: 0, items: 0 });
  let before: HoardGain = { gold: 0, items: 0 };
  for (let row: number = 2; row <= stair.mostSteps + 1; row += 1) {
    const gain: HoardGain = hoardGain(stair, row, shallow, 1000);
    assert.ok(gain.gold > before.gold && gain.items > before.items, `row ${row}`);
    assert.deepEqual(hoardGain(stair, row, stair.deepFrom, 1000), { gold: gain.gold * stair.deepTimes, items: gain.items * stair.deepTimes });
    before = gain;
  }
  assert.deepEqual(hoardGain(stair, stair.mostSteps + 9, shallow, 1000), before);
});

void test('a row of Wardens fills the hoard from the gold each victory paid, and never past what it may hold', (): void => {
  const world: World = onFloor(60);
  fellWarden(world);
  assert.deepEqual([world.run.hoard?.row, world.run.hoard?.gold, world.run.hoard?.items], [1, 0, 0]);
  let gold: number = 0;
  let items: number = 0;
  for (let row: number = 2; row <= 12; row += 1) {
    takeStair(world);
    const events: readonly WorldEvent[] = fellWarden(world);
    const ended = must(events.find((event: WorldEvent): event is Extract<WorldEvent, { readonly type: 'run_ended' }> => event.type === 'run_ended'), 'a clear');
    const gain: HoardGain = hoardGain(stair, row, ended.depth, must(ended.gold, 'victory gold'));
    gold += gain.gold;
    items = Math.min(stair.mostItems, items + gain.items);
    assert.deepEqual([world.run.hoard?.row, world.run.hoard?.gold, world.run.hoard?.items], [row, gold, items]);
  }
  assert.equal(items, stair.mostItems);
});

void test('a fall loses the hoard and starts the count again, and the floor goes on', (): void => {
  const world: World = onFloor(60);
  wardensInRow(world, 3);
  takeStair(world);
  world.player.invulnerable = 0;
  world.events = [];
  kill(world, world.player, { x: 0, z: 1 });
  assert.deepEqual(lost(idle(world)), { type: 'hoard_lost', row: 3, why: 'fell' });
  assert.equal('hoard' in world.run, false);
  assert.notEqual(world.run.active, null);
  world.player.alive = true;
  world.player.life = world.player.maxLife;
  fellWarden(world);
  assert.deepEqual([world.run.hoard?.row, world.run.hoard?.items], [1, 0]);
});

void test('a fall at the open stair loses the hoard too, and the count goes back to the Warden that just fell', (): void => {
  const world: World = onFloor(60);
  wardensInRow(world, 3);
  world.player.invulnerable = 0;
  world.events = [];
  kill(world, world.player, { x: 0, z: 1 });
  assert.deepEqual(lost(idle(world)), { type: 'hoard_lost', row: 3, why: 'fell' });
  assert.equal(lost(idle(world, 1)), undefined);
  assert.deepEqual([world.run.hoard?.row, world.run.hoard?.gold, world.run.hoard?.items], [1, 0, 0]);
  assert.equal(world.run.longest?.row, 3);
  world.player.alive = true;
  world.player.life = world.player.maxLife;
  takeStair(world);
  fellWarden(world);
  assert.deepEqual([world.run.hoard?.row, world.run.hoard?.items], [2, stair.items]);
});

void test('the hoard is lost the moment the clock runs out, and when the floor is left', (): void => {
  const late: World = onFloor(60);
  wardensInRow(late, 2);
  takeStair(late);
  late.run.elapsed = LADDER.limit - 0.1;
  assert.equal(lost(idle(late))?.why, undefined);
  assert.equal(lost(idle(late, 0.2))?.why, 'late');
  const lastTick: World = onFloor(60);
  wardensInRow(lastTick, 2);
  takeStair(lastTick);
  const events: readonly WorldEvent[] = fellWarden(lastTick, LADDER.limit);
  assert.equal(lost(events)?.why, 'late');
  assert.equal(events.some((event: WorldEvent): boolean => event.type === 'stair_opened'), false);
  assert.deepEqual([lastTick.run.hoard, lastTick.run.way], [undefined, undefined]);
  const left: World = onFloor(60);
  wardensInRow(left, 2);
  takeStair(left);
  left.events = [];
  enterZone(left, townZone(STAIR_CONTENT), { type: 'start' });
  assert.equal(lost(left.events)?.why, 'left');
  assert.equal(left.run.hoard, undefined);
  assert.equal(left.run.owed, undefined);
});

void test('a trip to town through a scroll in the middle of a floor neither wins nor loses the hoard', (): void => {
  const world: World = onFloor(60);
  wardensInRow(world, 2);
  takeStair(world);
  const held = world.run.hoard;
  openPortal(world, 1.6);
  goThrough(world, must(portalEndHere(world), 'a portal'));
  idle(world, 1);
  assert.equal(world.zone.kind, 'town');
  assert.deepEqual(world.run.hoard, held);
  goThrough(world, must(portalEndHere(world), 'a portal'));
  idle(world);
  assert.deepEqual(world.run.hoard, held);
  assert.notEqual(world.run.active, null);
});
