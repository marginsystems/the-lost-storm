import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { setupReward } from '../../sim/world/run-state.ts';
import type { World } from '../../sim/world/types.ts';
import { chooseDepth, firstPick, lawLine, rewardText, tableView, togglePin } from './run-table-model.ts';
import type { ConditionRow, TablePick } from './run-table-model.ts';

const content: Content = loadContent();
const ZONE: string = 'under_hall';

function atTable(): World {
  const world: World = worldIn(content, content.world.town, 4);
  world.player.level = 80;
  world.player.waypoints.push(ZONE);
  world.run.bestDepth = 60;
  world.service = { kind: 'descent', owner: 'descent_table', anchor: { x: 0, z: 0 } };
  return world;
}

function rowOf(world: World, pick: TablePick, id: string): ConditionRow {
  return must(tableView(world, pick).conditions.find((row: ConditionRow): boolean => row.id === id), id);
}

void test('the table says what the law of a depth does and what its leaders drop', (): void => {
  assert.equal(lawLine(content, 9), '');
  assert.equal(lawLine(content, 14), 'The Short Fuse: Every monster bursts where it dies. Step away from the fallen. The Warden and every pack leader drop 1 more item.');
  assert.match(lawLine(content, 20), /drop 2 more items\.$/);
  const world: World = atTable();
  assert.equal(tableView(world, { zone: ZONE, depth: 14, pins: [] }).depth.law, lawLine(content, 14));
  assert.equal(tableView(world, { zone: ZONE, depth: 14, pins: [] }).depth.gains, rewardText(setupReward(content, { zone: ZONE, depth: 14, pins: [] })));
});

void test('a condition the law already holds is closed at that depth, and moving there takes the pin off', (): void => {
  const world: World = atTable();
  const above: TablePick = togglePin(world, { zone: ZONE, depth: 9, pins: [] }, 'volatile');
  assert.equal(above.pins.length, 1);
  assert.deepEqual(chooseDepth(world, above, 12).pins, []);
  const below: TablePick = { zone: ZONE, depth: 12, pins: [] };
  assert.deepEqual(togglePin(world, below, 'volatile').pins, []);
  assert.equal(rowOf(world, below, 'volatile').open, false);
  assert.equal(rowOf(world, below, 'volatile').danger, 'Cannot be pinned with The Short Fuse');
  assert.equal(rowOf(world, below, 'brutal').open, true);
});

void test('a last run from before the laws opens and repeats without the condition the law now holds', (): void => {
  const world: World = atTable();
  world.player.gold = 1_000_000;
  world.run.last = { zone: ZONE, depth: 12, pins: [{ condition: 'volatile', pick: null }, { condition: 'brutal', pick: null }] };
  const kept: TablePick = { zone: ZONE, depth: 12, pins: [{ condition: 'brutal', pick: null }] };
  assert.deepEqual(firstPick(world), kept);
  assert.deepEqual(tableView(world, kept).again.command, { type: 'set_out', setup: kept, again: true });
});
