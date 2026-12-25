import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { EarlyShore, VoidShore } from '../content/story-types.ts';
import type { Content } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import { distance } from '../math.ts';
import { isWalkable } from '../nav/grid.ts';
import { createWorld } from './create.ts';
import { SHORE_COMES } from './shore-early.ts';
import { metresInland } from './shore.ts';
import { stepWorld } from './step.ts';
import type { GroundItem, World } from './types.ts';
import { wakeLength } from './wake.ts';

const content: Content = loadContent();
const rules: VoidShore = must(content.zones.get('between')?.void?.shore, 'shore rules');
const early: EarlyShore = must(rules.early, 'early shore');
const DT: number = 1 / 60;
const LEAD: number = 6;
const WALK_TO_JOURNAL: number = 8;
const STOPS_SHORT: number = 5;

function risen(seed: number): World {
  const world: World = createWorld(content, { seed, save: null, opening: true });
  wait(world, wakeLength(must(world.wake, 'wake').plan) + DT);
  assert.equal(world.wake, null);
  return world;
}

function wait(world: World, seconds: number): void {
  for (let step: number = 0; step < Math.round(seconds / DT); step += 1) stepWorld(world, [], DT);
}

function walk(world: World, dir: Vec2, done: () => boolean, limit: number): boolean {
  for (let spent: number = 0; !done() && spent < limit; spent += DT) stepWorld(world, [{ type: 'move', held: true, dest: { x: world.player.pos.x + dir.x * LEAD, z: world.player.pos.z + dir.z * LEAD } }], DT);
  return done();
}

function journal(world: World): GroundItem | null {
  return world.ground.find((ground: GroundItem): boolean => ground.find === 'journal') ?? null;
}

void test('the shore comes by itself to a hero who stands still, close enough to break at his feet', (): void => {
  const world: World = risen(3);
  wait(world, SHORE_COMES.waits - 0.2);
  assert.equal(world.shore, null);
  wait(world, 0.4);
  const inland: number = must(metresInland(world), 'metres inland');
  assert.ok(Math.abs(inland + SHORE_COMES.ahead) < 0.01, String(inland));
  assert.ok(isWalkable(world.grid, world.player.pos.x, world.player.pos.z));
  assert.equal(world.player.flags['opening'], 'begun');
});

void test('the journal then falls in front of a hero who goes on waiting, on open ground he can walk to', (): void => {
  const world: World = risen(4);
  wait(world, SHORE_COMES.findWaits - 0.2);
  assert.equal(journal(world), null);
  wait(world, 0.4);
  const lying: GroundItem = must(journal(world), 'journal');
  assert.ok(isWalkable(world.grid, lying.pos.x, lying.pos.z));
  assert.ok(Math.abs(distance(world.player.pos, lying.pos) - SHORE_COMES.findAhead) < 1);
  assert.ok((lying.pos.x - world.player.pos.x) * world.heading.x + (lying.pos.z - world.player.pos.z) * world.heading.z > 0);
  stepWorld(world, [{ type: 'pickup', groundId: lying.id }], DT);
  wait(world, 6);
  assert.equal(world.player.flags['first_choice'], 'took_journal');
});

void test('the journal also falls for a hero who walks onto the shore, stops short of it and waits', (): void => {
  const world: World = risen(8);
  walk(world, { x: 1, z: 0 }, (): boolean => world.voidWalked >= STOPS_SHORT, 20);
  stepWorld(world, [{ type: 'stop' }], DT);
  assert.ok(world.shore !== null && world.shore.came !== true);
  assert.equal(journal(world), null);
  for (let spent: number = 0; world.voidWaited === 0 && spent < 4; spent += DT) stepWorld(world, [], DT);
  assert.equal(journal(world), null);
  wait(world, SHORE_COMES.findWaits + 0.2);
  assert.ok(world.voidWalked < WALK_TO_JOURNAL);
  const lying: GroundItem = must(journal(world), 'journal');
  assert.ok(isWalkable(world.grid, lying.pos.x, lying.pos.z));
  assert.ok(distance(world.player.pos, lying.pos) < SHORE_COMES.findAhead + 2);
});

void test('a short stop on the way does not count as waiting', (): void => {
  const world: World = risen(5);
  for (let round: number = 0; round < 3; round += 1) {
    stepWorld(world, [{ type: 'move', held: false, dest: { x: world.player.pos.x, z: world.player.pos.z + 0.8 } }], DT);
    wait(world, SHORE_COMES.waits / 2);
  }
  assert.ok(world.voidWalked > 1 && world.voidWalked < early.after, String(world.voidWalked));
  assert.equal(world.shore, null);
});

void test('a hero who answers by running out to sea has the shore turn to face him within a few steps', (): void => {
  const world: World = risen(6);
  wait(world, SHORE_COMES.waits + 0.2);
  const facing: Vec2 = must(world.shore, 'shore').facing;
  const away: Vec2 = { x: -facing.x, z: -facing.z };
  const from: Vec2 = { ...world.player.pos };
  let walked: number = 0;
  let last: Vec2 = from;
  assert.ok(walk(world, away, (): boolean => {
    walked += Math.min(1, distance(last, world.player.pos));
    last = { ...world.player.pos };
    return (world.shore?.facing.x ?? 0) * away.x + (world.shore?.facing.z ?? 0) * away.z > 0.94;
  }, 20));
  assert.ok(walked < SHORE_COMES.stray + early.after + 2, String(walked));
});

void test('nothing comes to a hero who waits in the mist on the visit after the flash', (): void => {
  const world: World = risen(7);
  world.player.flags['next_count'] = 'flashed';
  wait(world, SHORE_COMES.findWaits + 2);
  assert.equal(world.shore, null);
  assert.equal(world.ground.length, 0);
});

function journalAfter(walks: boolean): number {
  const world: World = createWorld(content, { seed: 9, save: null, opening: true });
  let spent: number = 0;
  for (; journal(world) === null && spent < 30; spent += DT) stepWorld(world, walks && world.wake === null ? [{ type: 'move', held: true, dest: { x: world.player.pos.x + LEAD, z: world.player.pos.z } }] : [], DT);
  return spent;
}

void test('a new player has something to walk to within seven seconds of waking, whether he waits or walks', (): void => {
  assert.ok(journalAfter(false) < 7);
  assert.ok(journalAfter(true) < 6);
});
