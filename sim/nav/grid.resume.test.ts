import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../content/content.ts';
import type { Content, ZoneDef } from '../content/types.ts';
import { zoneOf } from '../../test/support.ts';
import type { NavGrid } from './grid.ts';
import { buildNavGrid, navGridPrepared, navGridWork } from './grid.ts';

const content: Content = loadContent();
const HEAD_START: number = 15;

function fresh(id: string): ZoneDef {
  return { ...zoneOf(content, id) };
}

function work(zone: ZoneDef): Generator<void, void> {
  return navGridWork(zone, content.props, content.surfaces, content.player.radius);
}

function stepsLeft(zone: ZoneDef): number {
  const rest: Generator<void, void> = work(zone);
  let steps: number = 0;
  while (rest.next().done !== true) steps += 1;
  return steps;
}

function built(zone: ZoneDef): NavGrid {
  return buildNavGrid(zone, content.props, content.surfaces, content.player.radius);
}

void test('a walking map left half built is carried on, not started over', (): void => {
  const whole: number = stepsLeft(fresh('under_hall'));
  const zone: ZoneDef = fresh('under_hall');
  const begun: Generator<void, void> = work(zone);
  for (let step: number = 0; step < HEAD_START; step += 1) begun.next();
  assert.equal(stepsLeft(zone), whole - HEAD_START);
  assert.equal(begun.next().done, true);
});

void test('entering a zone whose map is half built gives the same map as building it whole', (): void => {
  const zone: ZoneDef = fresh('lava_depths');
  const begun: Generator<void, void> = work(zone);
  for (let step: number = 0; step < HEAD_START; step += 1) begun.next();
  const carriedOn: NavGrid = built(zone);
  const whole: NavGrid = built(fresh('lava_depths'));
  assert.equal(navGridPrepared(zone, content.props, content.surfaces, content.player.radius), true);
  assert.deepEqual(carriedOn, whole);
});

void test('two half-built maps of different zones do not disturb each other', (): void => {
  const lava: ZoneDef = fresh('lava_depths');
  const hall: ZoneDef = fresh('under_hall');
  const first: Generator<void, void> = work(lava);
  const second: Generator<void, void> = work(hall);
  for (let step: number = 0; step < HEAD_START; step += 1) {
    first.next();
    second.next();
  }
  assert.deepEqual(built(hall), built(fresh('under_hall')));
  assert.deepEqual(built(lava), built(fresh('lava_depths')));
});

void test('more half-built maps than are kept still all finish', (): void => {
  const zones: readonly ZoneDef[] = ['under_hall', 'lava_depths', 'hall_of_time', 'keepers_gate'].map(fresh);
  const under: Generator<void, void>[] = zones.map(work);
  let turns: number = 0;
  let open: number = under.length;
  while (open > 0 && turns < 100_000) {
    turns += 1;
    open = under.filter((one: Generator<void, void>): boolean => one.next().done !== true).length;
  }
  assert.equal(open, 0);
  for (const zone of zones) assert.deepEqual(built(zone), built({ ...zone }));
});
