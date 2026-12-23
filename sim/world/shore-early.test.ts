import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { EarlyShore, ShoreProp, VoidShore } from '../content/story-types.ts';
import type { Content, ZoneDef } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import { distance } from '../math.ts';
import { isWalkable } from '../nav/grid.ts';
import { createWorld } from './create.ts';
import { clearFinds } from './encounters.ts';
import { shorePlacements } from './shore-props.ts';
import { fromShore } from './shore.ts';
import { stepWorld } from './step.ts';
import type { Command, EncounterState, GroundItem, ShoreState, World } from './types.ts';
import { wakeLength } from './wake.ts';

const content: Content = loadContent();
const between: ZoneDef = must(content.zones.get('between'), 'between');
const rules: VoidShore = must(between.void?.shore, 'shore rules');
const early: EarlyShore = must(rules.early, 'early shore');
const WALK = { dt: 1 / 60, lead: 6, limit: 90, slack: 1, aligned: 0.94, idle: 10, turn: Math.PI / 4 } as const;

function risen(seed: number): World {
  const world: World = createWorld(content, { seed, save: null, opening: true });
  const steps: number = Math.ceil(wakeLength(must(world.wake, 'wake').plan) / WALK.dt) + 1;
  for (let step: number = 0; step < steps; step += 1) stepWorld(world, [], WALK.dt);
  return world;
}

function walkUntil(world: World, dir: Vec2, done: () => boolean, limit: number = WALK.limit): boolean {
  for (let spent: number = 0; !done() && spent < limit; spent += WALK.dt) stepWorld(world, [{ type: 'move', held: true, dest: { x: world.player.pos.x + dir.x * WALK.lead, z: world.player.pos.z + dir.z * WALK.lead } } satisfies Command], WALK.dt);
  return done();
}

function laid(world: World, find: string): GroundItem | null {
  return world.ground.find((ground: GroundItem): boolean => ground.find === find) ?? null;
}

function take(world: World, ground: GroundItem, done: () => boolean): void {
  stepWorld(world, [{ type: 'pickup', groundId: ground.id }], WALK.dt);
  for (let spent: number = 0; !done() && spent < WALK.limit; spent += WALK.dt) stepWorld(world, [], WALK.dt);
  assert.ok(done(), `never reached ${String(ground.find)}`);
}

function finish(world: World, journal: GroundItem): void {
  take(world, journal, (): boolean => world.player.flags['first_choice'] === 'took_journal');
  stepWorld(world, [{ type: 'read', book: 'journal', page: 'do_not' }], WALK.dt);
  assert.equal(world.player.flags['opening'], 'read');
  assert.ok(walkUntil(world, world.heading, (): boolean => laid(world, 'blade') !== null));
  take(world, must(laid(world, 'blade'), 'blade'), (): boolean => world.player.equipped.weapon !== null);
  stepWorld(world, [{ type: 'travel', exit: 'into_the_hall' }], WALK.dt);
  for (let spent: number = 0; world.zone.id === between.id && spent < WALK.limit; spent += WALK.dt) stepWorld(world, [], WALK.dt);
  assert.equal(world.zone.id, 'hall_of_time');
}

void test('a hero who only stands still sees no shore, and one who takes a few steps does, before any journal', (): void => {
  const world: World = risen(3);
  for (let spent: number = 0; spent < WALK.idle; spent += WALK.dt) stepWorld(world, [], WALK.dt);
  assert.equal(world.shore, null);
  const from: Vec2 = { ...world.player.pos };
  assert.ok(walkUntil(world, { x: 1, z: 0 }, (): boolean => world.shore !== null));
  assert.ok(distance(from, world.player.pos) <= early.after + WALK.slack);
  assert.equal(laid(world, 'journal'), null);
  assert.equal(world.player.flags['opening'], 'begun');
});

void test('whichever way he walks off, the shore lies the way he is going, the journal lies on open ground there, and the road leads on to the Hall', (): void => {
  for (let turn: number = 0; turn < 8; turn += 1) {
    const dir: Vec2 = { x: Math.cos(turn * WALK.turn), z: Math.sin(turn * WALK.turn) };
    const world: World = risen(10 + turn);
    assert.ok(walkUntil(world, dir, (): boolean => world.shore !== null));
    const shore: ShoreState = must(world.shore, 'shore');
    assert.ok(shore.facing.x * dir.x + shore.facing.z * dir.z > WALK.aligned, `the shore faces away when he walks toward ${String(turn)}`);
    assert.ok(walkUntil(world, dir, (): boolean => laid(world, 'journal') !== null));
    const journal: GroundItem = must(laid(world, 'journal'), 'journal');
    assert.ok(isWalkable(world.grid, journal.pos.x, journal.pos.z));
    finish(world, journal);
  }
});

void test('turning back into the mist before the journal brings the shore round in front of him, and the road still leads to the Hall', (): void => {
  const world: World = risen(21);
  assert.ok(walkUntil(world, { x: 1, z: 0 }, (): boolean => world.shore !== null));
  assert.ok(walkUntil(world, { x: -1, z: 0 }, (): boolean => (world.shore?.facing.x ?? 0) < -WALK.aligned));
  assert.ok(walkUntil(world, { x: -1, z: 0 }, (): boolean => laid(world, 'journal') !== null));
  const lying: GroundItem = must(laid(world, 'journal'), 'journal');
  assert.ok(isWalkable(world.grid, lying.pos.x, lying.pos.z));
  finish(world, must(laid(world, 'journal'), 'journal'));
});

void test('once the light stands at the end of the road the shore stays where it is', (): void => {
  const world: World = risen(22);
  world.player.flags['first_choice'] = 'took_journal';
  world.player.flags['opening'] = 'read';
  world.player.flags['first_blade'] = 'found';
  stepWorld(world, [], WALK.dt);
  stepWorld(world, [], WALK.dt);
  const shore: ShoreState = must(world.shore, 'shore');
  const far: Vec2 = fromShore(shore, { x: 0, z: -(rules.ahead + early.stray * 2) });
  world.player.pos = { ...far };
  world.trail = { ...far };
  stepWorld(world, [], WALK.dt);
  assert.equal(world.shore?.facing, shore.facing);
});

void test('the visit after the flash brings no shore however far he walks', (): void => {
  const world: World = risen(23);
  world.player.flags['next_count'] = 'flashed';
  assert.ok(walkUntil(world, { x: 1, z: 0 }, (): boolean => world.voidWalked > early.after * 3));
  assert.equal(world.shore, null);
});

void test('a find lying where the shore comes round is moved off its rocks', (): void => {
  const world: World = risen(24);
  assert.ok(walkUntil(world, { x: 1, z: 0 }, (): boolean => laid(world, 'journal') !== null));
  const journal: GroundItem = must(laid(world, 'journal'), 'journal');
  const crag = must(shorePlacements(world).find((rock: ShoreProp): boolean => rock.prop === 'shore_crag_slab'), 'shore_crag_slab');
  const state = must(world.encounters.find((met: EncounterState): boolean => met.id === 'journal'), 'journal state');
  journal.pos = { x: crag.x, z: crag.z };
  state.pos = { x: crag.x, z: crag.z };
  assert.equal(isWalkable(world.grid, crag.x, crag.z), false);
  clearFinds(world);
  assert.ok(isWalkable(world.grid, journal.pos.x, journal.pos.z));
  assert.deepEqual(state.pos, journal.pos);
});

void test('a hero who walks off after reading has the shore come round, with the journal behind him and the blade still in reach', (): void => {
  const world: World = risen(25);
  assert.ok(walkUntil(world, { x: 1, z: 0 }, (): boolean => laid(world, 'journal') !== null));
  take(world, must(laid(world, 'journal'), 'journal'), (): boolean => world.player.flags['first_choice'] === 'took_journal');
  stepWorld(world, [{ type: 'read', book: 'journal', page: 'do_not' }], WALK.dt);
  assert.ok(walkUntil(world, { x: -1, z: 0 }, (): boolean => (world.shore?.facing.x ?? 0) < -WALK.aligned));
  const blade: GroundItem = must(laid(world, 'blade'), 'blade');
  assert.ok(isWalkable(world.grid, blade.pos.x, blade.pos.z));
  take(world, blade, (): boolean => world.player.equipped.weapon !== null);
});
