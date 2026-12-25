import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fellWarden, idle, onFloor, STAIR_CONTENT, wardensInRow } from '../../test/stair-support.ts';
import { must } from '../../test/support.ts';
import type { SaveData } from '../save.ts';
import { readSave, toSave } from '../save.ts';
import { createWorld } from './create.ts';
import { goThrough, openPortal, portalEndHere } from './portal.ts';
import { HOARD } from './run-spoils.ts';
import { readRun } from './run-save.ts';
import { copyRun } from './run-state.ts';
import { takeStair } from './run-stair.ts';
import type { RunState } from './run-types.ts';
import type { World } from './types.ts';

const stair = must(STAIR_CONTENT.runTable.stair, 'a stair');

function reload(world: World): World {
  const save: SaveData = must(readSave(STAIR_CONTENT, JSON.parse(JSON.stringify(toSave(world)))), 'a save');
  return createWorld(STAIR_CONTENT, { seed: 9, save, opening: false });
}

function readBack(run: RunState, over: Readonly<Record<string, unknown>>): RunState {
  const raw: unknown = JSON.parse(JSON.stringify(copyRun(run)));
  return readRun(STAIR_CONTENT, { ...(typeof raw === 'object' ? raw : {}), ...over });
}

void test('a floor in the middle of a row comes back with its hoard and its record', (): void => {
  const world: World = onFloor(60);
  wardensInRow(world, 3);
  takeStair(world);
  idle(world);
  const back: World = reload(world);
  assert.deepEqual(back.run.hoard, world.run.hoard);
  assert.deepEqual(back.run.longest, world.run.longest);
  assert.equal(back.run.active?.depth, world.run.active?.depth);
});

void test('a save made after the Warden fell wakes in the Hideout and wins the hoard there', (): void => {
  const world: World = onFloor(60);
  wardensInRow(world, 2);
  const held = must(world.run.hoard, 'a hoard');
  const back: World = reload(world);
  assert.equal(back.zone.kind, 'town');
  assert.ok(idle(back).some((event): boolean => event.type === 'hoard_won' && event.items === held.items));
});

void test('a hoard half paid out is paid out in full after a reload', (): void => {
  const world: World = onFloor(60);
  wardensInRow(world, 4);
  goThrough(world, must(portalEndHere(world), 'a way home'));
  idle(world, HOARD.hush + HOARD.every * 3);
  const waiting = must(world.run.owed, 'the rest');
  const back: World = reload(world);
  back.ground = [];
  idle(back, HOARD.hush + HOARD.every * (waiting.items + 2));
  assert.equal(back.ground.filter((ground): boolean => ground.content.kind === 'item').length, waiting.items);
  assert.equal(back.run.owed, undefined);
});

void test('a save in the Hideout while a floor waits behind a portal cannot turn the hoard into a win', (): void => {
  const world: World = onFloor(60);
  wardensInRow(world, 2);
  takeStair(world);
  openPortal(world, 1.6);
  goThrough(world, must(portalEndHere(world), 'a portal'));
  idle(world);
  assert.notEqual(world.run.hoard, undefined);
  const back: World = reload(world);
  assert.equal(back.run.hoard, undefined);
  assert.equal(idle(back, 2).some((event): boolean => event.type === 'hoard_won'), false);
});

void test('an old save reads as before, and made-up values are cut down or dropped', (): void => {
  const world: World = onFloor(60);
  wardensInRow(world, 2);
  const run: RunState = world.run;
  const hoard = must(run.hoard, 'a hoard');
  const plain: RunState = readBack(run, { hoard: undefined, owed: undefined, longest: undefined });
  assert.deepEqual([plain.hoard, plain.owed, plain.longest, plain.way], [undefined, undefined, undefined, undefined]);
  assert.equal(readBack(run, { hoard: { ...hoard, items: 9999 } }).hoard?.items, stair.mostItems);
  assert.equal(readBack(run, { hoard: { ...hoard, row: 9999 } }).hoard?.row, run.clears);
  assert.equal(readBack(run, { hoard: { ...hoard, level: 9999 } }).hoard?.level, STAIR_CONTENT.player.xp.maxLevel);
  for (const wrong of [{ monster: 'nobody' }, { zone: 'hideout' }, { rank: 'normal' }]) assert.equal(readBack(run, { hoard: { ...hoard, ...wrong } }).hoard, undefined);
  assert.equal(readBack(run, { active: { zone: 'nowhere', depth: 60, pins: [] } }).hoard, undefined);
  assert.equal(readBack(run, { owed: { ...hoard, gold: 0, items: 0 } }).owed, undefined);
  assert.equal(readBack(run, { owed: { ...hoard, items: stair.mostItems * 2 } }).owed?.items, stair.mostItems * 2);
  assert.deepEqual(readBack(run, { longest: { row: 9999, depth: 9999 } }).longest, { row: run.clears, depth: run.bestDepth });
});

void test('a hero who never cleared a Descent has no record', (): void => {
  const world: World = onFloor(1);
  assert.equal(readRun(STAIR_CONTENT, { bestDepth: 0, clears: 0, longest: { row: 3, depth: 3 }, hoard: { row: 2 } }).longest, undefined);
  fellWarden(world);
  assert.equal(world.run.longest?.row, 1);
});
