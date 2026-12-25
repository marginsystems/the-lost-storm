import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { ZoneEncounter } from '../content/story-types.ts';
import type { Content, ZoneDef, ZoneExit } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import { distance } from '../math.ts';
import { createWorld } from './create.ts';
import { LIGHT_SEEKS } from './light-seek.ts';
import { stepWorld } from './step.ts';
import type { Command, EncounterState, World } from './types.ts';
import { wakeLength } from './wake.ts';

const content: Content = loadContent();
const DT: number = 1 / 60;
const opening: ZoneDef = must(content.zones.get(must(content.world.opening, 'opening zone')), 'opening');
const light: ZoneEncounter = must(opening.void?.encounters.find((met: ZoneEncounter): boolean => met.shoreAt !== null), 'light on the shore');

const RUN = { lead: 6, limit: 30, still: 0.01, frames: 3, far: 26 } as const;

type Steer = (world: World, clock: number) => readonly Command[];

function exitOf(world: World): ZoneExit {
  return must(world.zone.exits.find((exit: ZoneExit): boolean => light.find.type === 'exit' && exit.id === light.find.exit), 'light exit');
}

function stands(world: World): Vec2 {
  const exit: ZoneExit = exitOf(world);
  return { x: exit.x - world.shift.x, z: exit.z - world.shift.z };
}

function away(world: World): number {
  return distance(exitOf(world), world.player.pos);
}

function lit(seed: number): World {
  const world: World = createWorld(content, { seed, save: null, opening: true });
  const wake = must(world.wake, 'wake');
  for (let step: number = 0; step < Math.ceil(wakeLength(wake.plan) / DT) + 1; step += 1) stepWorld(world, [], DT);
  Object.assign(world.player.flags, { opening: 'read', first_choice: 'took_journal', first_blade: 'found' });
  const placed = (): boolean => world.encounters.some((state: EncounterState): boolean => state.id === light.id && state.pos !== null);
  for (let clock: number = 0; !placed() && clock < RUN.limit; clock += DT) stepWorld(world, [], DT);
  assert.ok(placed(), 'the light never stood on the shore');
  return world;
}

function walk(world: World, x: number, z: number): Command {
  const size: number = Math.hypot(x, z);
  return { type: 'move', held: true, dest: { x: world.player.pos.x + (x / size) * RUN.lead, z: world.player.pos.z + (z / size) * RUN.lead } };
}

function toLight(world: World): Command {
  return walk(world, exitOf(world).x - world.player.pos.x, exitOf(world).z - world.player.pos.z);
}

function fromLight(world: World): Command {
  return walk(world, world.player.pos.x - exitOf(world).x, world.player.pos.z - exitOf(world).z);
}

function aside(world: World): Command {
  return walk(world, exitOf(world).z - world.player.pos.z, world.player.pos.x - exitOf(world).x);
}

function circle(turn: number): Steer {
  return (world: World, clock: number): readonly Command[] => [walk(world, Math.cos(clock * turn), Math.sin(clock * turn))];
}

function run(world: World, seconds: number, steer: Steer): void {
  for (let clock: number = 0; clock < seconds - DT / 2; clock += DT) stepWorld(world, steer(world, clock), DT);
}

function walked(world: World): number {
  return must(world.encounters.find((state: EncounterState): boolean => state.id === light.id), 'light state').moving;
}

function walkedUntilMoved(world: World, steer: Steer): number {
  const from: Vec2 = stands(world);
  const before: number = walked(world);
  for (let clock: number = 0; distance(stands(world), from) < RUN.still && clock < RUN.limit; clock += DT) stepWorld(world, steer(world, clock), DT);
  return walked(world) - before;
}

function crossesFrom(world: World, steer: Steer): void {
  const from: Vec2 = stands(world);
  for (let clock: number = 0; world.zone.id === opening.id && away(world) > exitOf(world).radius && clock < RUN.limit; clock += DT) {
    stepWorld(world, steer(world, clock), DT);
    if (world.zone.id === opening.id) assert.ok(distance(stands(world), from) < RUN.still, `the light moved after ${clock.toFixed(2)} s`);
  }
}

void test('a light the hero runs to after a click keeps its place until he crosses, however long he walked before', (): void => {
  for (const before of [LIGHT_SEEKS.after - 2, LIGHT_SEEKS.after - 0.2]) {
    const world: World = lit(41);
    run(world, before, (now: World): readonly Command[] => [fromLight(now)]);
    assert.ok(away(world) > RUN.far);
    stepWorld(world, [{ type: 'travel', exit: exitOf(world).id }], DT);
    crossesFrom(world, (): readonly Command[] => []);
    for (let clock: number = 0; world.zone.id === opening.id && clock < 1; clock += DT) stepWorld(world, [], DT);
    assert.notEqual(world.zone.id, opening.id);
  }
});

void test('a light the hero walks to with the button, the keys or the stick held keeps its place too', (): void => {
  const world: World = lit(42);
  run(world, LIGHT_SEEKS.after - 0.2, (now: World): readonly Command[] => [fromLight(now)]);
  assert.ok(away(world) > RUN.far);
  crossesFrom(world, (now: World): readonly Command[] => [toLight(now)]);
  assert.equal(world.zone.id, opening.id);
  assert.ok(away(world) <= exitOf(world).radius);
});

void test('a single step aside on the way to the light does not send it away', (): void => {
  const world: World = lit(43);
  run(world, LIGHT_SEEKS.after - 1, (now: World): readonly Command[] => [fromLight(now)]);
  crossesFrom(world, (now: World, clock: number): readonly Command[] => [clock > 2 && clock < 2.3 ? aside(now) : toLight(now)]);
});

void test('a hero who walks away from the light meets it after the promised time, to the step', (): void => {
  const world: World = lit(44);
  const spent: number = walkedUntilMoved(world, (now: World): readonly Command[] => [fromLight(now)]);
  assert.ok(Math.abs(spent - LIGHT_SEEKS.after) <= RUN.frames * DT, `${spent.toFixed(2)} s`);
  assert.ok(away(world) <= LIGHT_SEEKS.near);
});

void test('a hero who walks in circles meets the light after the promised time, at the latest when he next turns away from it', (): void => {
  for (const turn of [4, 2.5, 1.6]) {
    const world: World = lit(45);
    const spent: number = walkedUntilMoved(world, circle(turn));
    assert.ok(spent >= LIGHT_SEEKS.after - RUN.frames * DT && spent <= LIGHT_SEEKS.after + Math.PI / turn, `turning at ${turn}: ${spent.toFixed(2)} s`);
    assert.ok(away(world) <= LIGHT_SEEKS.near);
  }
});

void test('a hero who was beside the light and walks off keeps it where it stands for the whole time again', (): void => {
  const world: World = lit(46);
  for (let clock: number = 0; away(world) > LIGHT_SEEKS.near - 6 && clock < RUN.limit; clock += DT) stepWorld(world, [toLight(world)], DT);
  const from: Vec2 = stands(world);
  run(world, LIGHT_SEEKS.after + 1, circle(2.5));
  assert.ok(away(world) < LIGHT_SEEKS.near);
  while (away(world) <= LIGHT_SEEKS.near) stepWorld(world, [fromLight(world)], DT);
  assert.ok(distance(stands(world), from) < RUN.still);
  const spent: number = walkedUntilMoved(world, (now: World): readonly Command[] => [fromLight(now)]);
  assert.ok(Math.abs(spent - LIGHT_SEEKS.after) <= RUN.frames * DT, `${spent.toFixed(2)} s`);
});

void test('waiting never moves the light, not even once the time is up', (): void => {
  const world: World = lit(47);
  run(world, LIGHT_SEEKS.after - 0.1, (now: World): readonly Command[] => [fromLight(now)]);
  const from: Vec2 = stands(world);
  stepWorld(world, [{ type: 'stop' }], DT);
  run(world, LIGHT_SEEKS.after, (): readonly Command[] => []);
  assert.ok(distance(stands(world), from) < RUN.still);
});
