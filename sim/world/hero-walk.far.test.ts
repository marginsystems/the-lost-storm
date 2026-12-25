import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content, ZoneExit } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import { distance } from '../math.ts';
import { isWalkable } from '../nav/grid.ts';
import { findPath } from '../nav/path.ts';
import { BOT } from '../bot.ts';
import { stepWorld } from './step.ts';
import type { Command, World } from './types.ts';

const content: Content = loadContent();

const FAR = {
  zone: 'under_hall_3',
  search: 24000,
  over: { x: 150, z: 126 },
  seconds: 60,
  gone: 12,
} as const;

function quiet(zone: string): World {
  const world: World = worldIn(content, zone, 3);
  world.monsters = [];
  world.zone = { ...world.zone, packs: [] };
  return world;
}

function walkedAfter(world: World, orders: (step: number) => Command[], seconds: number): number {
  const from: Vec2 = { ...world.player.pos };
  for (let step: number = 0; step * BOT.step < seconds; step += 1) stepWorld(world, orders(step), BOT.step);
  return distance(from, world.player.pos);
}

function farSpot(world: World): Vec2 {
  const spots: Vec2[] = [];
  for (let ring: number = 30; ring <= 60; ring += 5) for (let turn: number = 0; turn < 24; turn += 1) spots.push({ x: world.player.pos.x + Math.cos((turn / 12) * Math.PI) * ring, z: world.player.pos.z + Math.sin((turn / 12) * Math.PI) * ring });
  return must(spots.find((spot: Vec2): boolean => isWalkable(world.grid, spot.x, spot.z) && findPath(world.grid, world.player.pos, spot).length === 0 && findPath(world.grid, world.player.pos, spot, FAR.search).length > 0), 'a spot a short search misses');
}

void test('a click on a far part of the map that a short search misses still starts the walk', (): void => {
  const world: World = quiet(FAR.zone);
  world.player.pos = { ...FAR.over };
  const dest: Vec2 = farSpot(world);
  const walked: number = walkedAfter(world, (step: number): Command[] => (step === 0 ? [{ type: 'move', held: false, dest }] : []), 6);
  assert.ok(walked > FAR.gone, `${walked.toFixed(1)} m`);
});

void test('a button held a moment too long on the far map does not stop the walk', (): void => {
  const world: World = quiet(FAR.zone);
  world.player.pos = { ...FAR.over };
  const dest: Vec2 = farSpot(world);
  const walked: number = walkedAfter(world, (step: number): Command[] => (step < 24 ? [{ type: 'move', held: step > 0, dest }] : []), 6);
  assert.ok(walked > FAR.gone, `${walked.toFixed(1)} m`);
});

void test('a button held on a far part of the map from a standstill starts the walk and keeps it', (): void => {
  const world: World = quiet(FAR.zone);
  world.player.pos = { ...FAR.over };
  const dest: Vec2 = farSpot(world);
  const walked: number = walkedAfter(world, (): Command[] => [{ type: 'move', held: true, dest }], 6);
  assert.ok(walked > FAR.gone, `${walked.toFixed(1)} m`);
});

void test('a far way out picked on the map is walked to and taken', (): void => {
  const world: World = quiet(FAR.zone);
  const exit: ZoneExit = must(world.zone.exits.find((candidate: ZoneExit): boolean => candidate.to === 'lava_depths'), 'the way down');
  const road: Vec2[] = findPath(world.grid, world.player.pos, exit, world.grid.columns * world.grid.rows);
  const start: Vec2 = must(road.findLast((corner: Vec2): boolean => findPath(world.grid, corner, exit).length === 0), 'a corner a short search misses the exit from');
  world.player.pos = { ...start };
  walkedAfter(world, (step: number): Command[] => (step === 0 ? [{ type: 'travel', exit: exit.id }] : []), FAR.seconds);
  assert.equal(world.zone.id, exit.to);
});
