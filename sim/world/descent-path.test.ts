import { smallVoids } from './descent-compose.ts';
import { createHash } from 'node:crypto';
import { readRun } from './run-save.ts';
import type { RunSetup } from './run-types.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import { routedGrid } from '../nav/grid.ts';
import { nearestReached, reachFrom } from '../nav/path.ts';
import { zoneGrid } from '../nav/marker-bodies.ts';
import { readSave, toSave } from '../save.ts';
import { kill } from './combat.ts';
import { createWorld } from './create.ts';
import { buildDescent, floorOf, forkCount, PATH, pathPowers } from './descent-path.ts';
import { isExplored, revealAround } from './exploration.ts';
import { goThrough, portalEndHere, openPortal, stepBossPortals } from './portal.ts';
import { setOut } from './run-table.ts';
import { stepDescent } from './run-trial.ts';
import type { World } from './types.ts';

const content = loadContent();
const zone = 'dam_of_hours';

function trip(seed: number, depth: number = 1): World {
  const world = worldIn(content, content.world.town, seed);
  world.player.level = 70;
  world.player.gold = 0;
  world.player.waypoints.push(zone);
  world.run.bestDepth = depth - 1;
  world.run.clears = depth - 1;
  world.service = { kind: 'descent', owner: 'descent_table', anchor: { x: 0, z: 0 } };
  setOut(world, { zone, depth, pins: [], route: { seed: 0, choices: [true] } });
  assert.deepEqual(world.run.active?.route?.choices, []);
  return world;
}

void test('every reached ground produces connected forks and an arena without changing the campaign', (): void => {
  for (const id of content.runTable.levels) {
    const host = must(content.zones.get(id), id);
    for (const seed of [1, 23, 56]) {
      const depth = seed === 1 ? 1 : 10;
      const floor = buildDescent(content, host, { zone: id, depth, pins: [], route: { layout: 2, seed, choices: [] } });
      const path = must(floorOf(floor), id);
      assert.equal(floorOf(host), undefined);
      assert.equal(path.forks.length, forkCount(depth));
      assert.deepEqual(smallVoids(floor.tiles), []);
      const grid = routedGrid(zoneGrid(content, floor, {}));
      const reached = reachFrom(grid, floor.playerStart);
      assert.ok(nearestReached(grid, reached, { x: path.middle, z: path.arena }, 0), id);
      for (const pack of floor.packs) assert.ok(nearestReached(grid, reached, pack, 0), id + ' unreachable pack ' + seed);
      for (const fork of path.forks) {
        for (const x of [fork.left, fork.right]) {
          const gate = { x, z: fork.cut };
          assert.ok(nearestReached(grid, reached, gate, 0), id);
        }
      }
    }
  }
});

void test('an active save restores its floor and committed decisions, with no shared campaign fog', (): void => {
  const world = trip(57, 7);
  const fork = must(floorOf(world.zone)?.forks[0], 'first');
  world.player.pos = { x: fork.redLeft ? fork.left : fork.right, z: fork.cut };
  stepDescent(world);
  const campaign = world.player.explored[zone];
  assert.equal(isExplored(world, fork.left, fork.cut), false);
  revealAround(world, { x: fork.left, z: fork.cut });
  assert.equal(isExplored(world, fork.left, fork.cut), true);
  assert.equal(world.player.explored[zone], campaign);
  const save = must(readSave(content, toSave(world)), 'save');
  const copy = createWorld(content, { save, seed: 48, opening: false });
  assert.deepEqual(copy.zone.tiles, world.zone.tiles);
  assert.deepEqual(copy.run.active?.route?.choices, [true]);
  assert.notDeepEqual(trip(7, 7).zone.tiles, world.zone.tiles);
  openPortal(world, 2);
  const floor = world.zone;
  goThrough(world, must(portalEndHere(world), 'portal'));
  goThrough(world, must(portalEndHere(world), 'return'));
  assert.equal(world.zone, floor);
  assert.deepEqual(world.run.active?.route?.choices, [true]);
});

void test('leaving town for a new run retires the previous floor and its return portal', (): void => {
  const world = trip(20);
  openPortal(world, 2);
  goThrough(world, must(portalEndHere(world), 'portal'));
  const next = must(content.runTable.levels.find((id) => id !== zone), 'next');
  world.player.waypoints.push(next);
  world.service = { kind: 'descent', owner: 'descent_table', anchor: { x: 0, z: 0 } };
  setOut(world, { zone: next, depth: 1, pins: [], route: { seed: 0, choices: [] } });
  assert.equal(world.run.active?.zone, next);
  assert.equal(world.portal, null);
  assert.ok(world.events.some((event) => event.type === 'run_ended' && event.zone === zone && event.end === 'left'));
});

function victory(risk: boolean): number {
  const world = trip(3);
  const path = must(floorOf(world.zone), 'path');
  const setup = must(world.run.active, 'setup');
  for (const monster of world.monsters.slice()) if (monster.alive) kill(world, monster, { x: 0, z: 1 });
  assert.equal(world.runTrial?.wardenId, null);
  for (const fork of path.forks) {
    for (const red of [risk, !risk]) {
      world.player.pos = { x: red === fork.redLeft ? fork.left : fork.right, z: fork.cut };
      stepDescent(world);
    }
  }
  assert.deepEqual(setup.route?.choices, path.forks.map((): boolean => risk));
  world.player.pos = { x: path.middle, z: path.arena };
  stepDescent(world);
  const warden = must(world.monsters.find((enemy): boolean => enemy.id === world.runTrial?.wardenId), 'warden');
  for (const fork of path.forks) assert.equal(warden.def.mods.includes(fork.power), risk);
  assert.equal(pathPowers(world.zone, setup).length, risk ? path.forks.length : 0);
  world.ground = [];
  kill(world, warden, { x: 0, z: 1 });
  stepBossPortals(world);
  assert.ok(portalEndHere(world));
  assert.equal(world.run.clears, 1);
  assert.equal(world.run.active, null);
  assert.equal(toSave(world).zone, content.world.town);
  const gold = world.ground.flatMap((item): number[] => item.content.kind === 'gold' ? [item.content.amount] : []);
  return must(gold.at(-1), 'clear gold');
}

void test('first crossing binds the Warden powers and increases the victory payout exactly once per red banner', (): void => {
  assert.equal(victory(true), victory(false) * (1 + forkCount(1) * PATH.gold));
});

void test('an unversioned save keeps its original layout and banner rewards', (): void => {
  const active = { zone, pins: [], depth: 1, route: { seed: 57, choices: [true] } };
  const saved = readRun(content, { active, last: active, clears: 0, bestDepth: 0 });
  const setup = must(saved.active, 'legacy run');
  assert.equal(setup.route?.layout, 1);
  const floor = buildDescent(content, must(content.zones.get(zone), zone), setup);
  assert.equal(createHash('sha256').update(floor.tiles.join('\n')).digest('hex'), '2fb34f861341287422e0e19bad85d56ee924c5aa145c71c12f22cb665363ec19');
  assert.deepEqual(floorOf(floor)?.forks, [
    { cut: 105, left: 25, right: 61, redLeft: false, power: 'swift' },
    { cut: 55, left: 25, right: 61, redLeft: true, power: 'brutal' },
  ]);
  assert.deepEqual(pathPowers(floor, setup), ['swift']);
});

void test('free launches vary paths, not just paint, lengths or lane rewards', (): void => {
  const host = must(content.zones.get(zone), zone);
  const patterns: Set<string> = new Set();
  const bends: Set<number> = new Set();
  const boundaries: Set<string> = new Set();
  for (let seed = 1; seed <= 32; seed += 1) {
    const setup: RunSetup = { zone, depth: 1, pins: [], route: { layout: 2, seed, choices: [] } };
    const floor = buildDescent(content, host, setup);
    const path = must(floorOf(floor), zone);
    boundaries.add(path.boundary);
    bends.add(path.middle - floor.playerStart.x);
    const widths: string[] = [];
    for (const fork of path.forks) {
      const row = Math.floor(fork.cut / floor.cellSize);
      const gate = must(floor.tiles[row], 'gate row');
      assert.equal(gate.trim().split(/ +/u).length, 2);
      for (const x of [fork.left, fork.right]) assert.notEqual(gate[Math.floor(x / floor.cellSize)], ' ');
      widths.push(floor.tiles.slice(row - 14, row - 4).map((line): string => line.trim().split(/ +/u).map((lane): number => lane.length).join(',')).join('/'));
    }
    patterns.add(widths.join(';'));
    for (const prop of floor.props) assert.ok(content.props.has(prop.prop), prop.prop);
  }
  assert.ok(patterns.size >= 28 && bends.size >= 10 && boundaries.size >= 2);
  assert.equal(trip(42).run.active?.route?.layout, 2);
});

void test('fill small enclosed holes but preserve a broad island and the exterior', (): void => {
  assert.equal(smallVoids(['xxxxx', 'x  xx', 'x  xx', 'xxxxx']).length, 4);
  assert.equal(smallVoids(['xxxxx', 'x   x', 'x   x', 'x   x', 'xxxxx']).length, 0);
  assert.equal(smallVoids(['xxxxx', 'x    ', 'xxxxx']).length, 0);
});
