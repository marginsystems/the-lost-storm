import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fellWarden, idle, onFloor, STAIR_CONTENT, wardensInRow } from '../../test/stair-support.ts';
import { must } from '../../test/support.ts';
import { goThrough, portalEndHere } from '../../sim/world/portal.ts';
import { hoardGain } from '../../sim/world/run-hoard.ts';
import { takeStair } from '../../sim/world/run-stair.ts';
import type { World } from '../../sim/world/types.ts';
import { descentHoardModel, hoardLostText, hoardText, longestRowText, stairName } from './descent-hoard.ts';
import type { DescentHoardModel, WayView } from './descent-hoard.ts';
import { descentBarModel } from './descent-status.ts';
import { depthRoman } from './run-table-model.ts';

const stair = must(STAIR_CONTENT.runTable.stair, 'a stair');

function ways(world: World): { readonly home: WayView; readonly down: WayView } {
  const model: DescentHoardModel = descentHoardModel(world);
  return { home: must(model.home, 'a way home'), down: must(model.down, 'a way down') };
}

void test('a first floor says nothing about a hoard, and its stair is only a name until it opens', (): void => {
  const world: World = onFloor(60);
  assert.deepEqual(descentHoardModel(world), { line: '', home: null, down: null });
  assert.equal(stairName(world), 'The Long Stair');
});

void test('after the first Warden both ways are named: the drops you keep, and the floor and the first pieces that wait below', (): void => {
  const world: World = onFloor(60);
  fellWarden(world);
  const way = must(world.run.way, 'a way down');
  const place: string = `Depth ${depthRoman(way.depth)} · ${must(STAIR_CONTENT.zones.get(way.zone), 'a ground').name}`;
  const { home, down } = ways(world);
  assert.deepEqual(home, { title: 'Portal home', line: 'Keep your drops', note: 'No hoard yet' });
  assert.deepEqual(down, { title: 'Long Stair down', line: place, note: `Next Warden adds ${stair.items} items and gold` });
  assert.equal(stairName(world), place);
  assert.deepEqual(descentBarModel(world), { shown: true, warden: false, heading: 'The Long Stair is open · 1 Warden', sub: '', fraction: 1 });
});

void test('with a hoard the way home names what it wins, and the way down what the next Warden adds', (): void => {
  const world: World = onFloor(60);
  wardensInRow(world, 3);
  const hoard = must(world.run.hoard, 'a hoard');
  const { home, down } = ways(world);
  assert.deepEqual([home.line, home.note], ['Win the hoard', `${hoard.items} items and ${hoard.gold} gold`]);
  const next: number = hoardGain(stair, 4, must(world.run.way, 'a way').depth, 0).items;
  assert.equal(down.note, `Next Warden adds ${next} items and gold`);
  assert.match(descentBarModel(world).heading, /3 Wardens in a row$/);
});

void test('a full hoard promises gold only', (): void => {
  const world: World = onFloor(60);
  wardensInRow(world, 2);
  world.run.hoard = { ...must(world.run.hoard, 'a hoard'), items: stair.mostItems };
  assert.equal(ways(world).down.note, 'Next Warden adds gold');
});

void test('on the way down the line names what is at stake, and it is gone after a fall and in the Hideout', (): void => {
  const world: World = onFloor(60);
  fellWarden(world);
  takeStair(world);
  assert.equal(descentHoardModel(world).line, 'The next Warden starts your hoard · Lost if you fall');
  fellWarden(world);
  takeStair(world);
  const hoard = must(world.run.hoard, 'a hoard');
  assert.equal(descentHoardModel(world).line, `Hoard: ${hoardText(hoard)} · Lost if you fall`);
  world.player.alive = false;
  idle(world);
  assert.equal(descentHoardModel(world).line, '');
  const home: World = onFloor(60);
  wardensInRow(home, 2);
  goThrough(home, must(portalEndHere(home), 'a way home'));
  idle(home);
  assert.deepEqual(descentHoardModel(home), { line: '', home: null, down: null });
  assert.equal(descentBarModel(home).shown, false);
});

void test('counts read as words for one and for many, and each loss has its own line', (): void => {
  assert.equal(hoardText({ items: 1, gold: 0 }), '1 item');
  assert.equal(hoardText({ items: 3, gold: 20 }), '3 items and 20 gold');
  assert.equal(longestRowText(undefined), '');
  assert.equal(longestRowText({ row: 1, depth: 60 }), `Longest row: 1 Warden, down to Depth ${depthRoman(60)}`);
  assert.equal(longestRowText({ row: 4, depth: 80 }), `Longest row: 4 Wardens, down to Depth ${depthRoman(80)}`);
  assert.equal(new Set<string>([hoardLostText('fell'), hoardLostText('late'), hoardLostText('left')]).size, 3);
});
