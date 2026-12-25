import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { ZoneEncounter, ZoneVoid } from '../content/story-types.ts';
import type { Content, ZoneDef, ZoneExit } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import { distance } from '../math.ts';
import { createWorld } from './create.ts';
import { stepWorld } from './step.ts';
import type { Command, EncounterState, World } from './types.ts';
import { beginVoid, wakeLength } from './wake.ts';

const content: Content = loadContent();
const DT: number = 1 / 60;
const RUN = { lead: 6, limit: 60, still: 0.01, steep: 10, turned: 1 } as const;
const opening: ZoneDef = must(content.zones.get(must(content.world.opening, 'opening zone')), 'opening');
const rules: ZoneVoid = must(opening.void, 'void rules');
const home: ZoneEncounter = must(rules.encounters.find((met: ZoneEncounter): boolean => met.find.type === 'exit' && met.shoreAt === null), 'light without a place of its own');

function exitOf(world: World): ZoneExit {
  return must(world.zone.exits.find((exit: ZoneExit): boolean => home.find.type === 'exit' && exit.id === home.find.exit), 'light exit');
}

function stands(world: World): Vec2 {
  const exit: ZoneExit = exitOf(world);
  return { x: exit.x - world.shift.x, z: exit.z - world.shift.z };
}

function lit(): World {
  const world: World = createWorld(content, { seed: 52, save: null, opening: true });
  const wake = must(world.wake, 'wake');
  for (let step: number = 0; step < Math.ceil(wakeLength(wake.plan) / DT) + 1; step += 1) stepWorld(world, [], DT);
  Object.assign(world.player.flags, { opening: 'read', first_choice: 'took_journal', first_blade: 'found', next_count: 'flashed', second_choice: 'took_journal' });
  beginVoid(world, 'return');
  const placed = (): boolean => world.encounters.some((state: EncounterState): boolean => state.id === home.id && state.pos !== null);
  for (let clock: number = 0; !placed() && clock < RUN.limit; clock += DT) stepWorld(world, [walk(world, 0, -1)], DT);
  assert.ok(placed(), 'the light was never laid');
  return world;
}

function walk(world: World, x: number, z: number): Command {
  const size: number = Math.hypot(x, z);
  return { type: 'move', held: true, dest: { x: world.player.pos.x + (x / size) * RUN.lead, z: world.player.pos.z + (z / size) * RUN.lead } };
}

function past(world: World): Command {
  const x: number = exitOf(world).x - world.player.pos.x;
  const z: number = exitOf(world).z - world.player.pos.z;
  const turn: number = ((90 - RUN.steep) * Math.PI) / 180;
  return walk(world, x * Math.cos(turn) - z * Math.sin(turn), x * Math.sin(turn) + z * Math.cos(turn));
}

function off(world: World): Command {
  return walk(world, world.player.pos.x - exitOf(world).x, world.player.pos.z - exitOf(world).z);
}

void test('a hero who comes closer in a wide curve has not strayed, so the light stays when he first turns away', (): void => {
  const world: World = lit();
  const from: Vec2 = stands(world);
  const before: number = distance(exitOf(world), world.player.pos);
  for (let clock: number = 0; clock < rules.wander.seconds + RUN.turned; clock += DT) stepWorld(world, [past(world)], DT);
  assert.ok(distance(exitOf(world), world.player.pos) < before);
  for (let clock: number = 0; clock < RUN.turned; clock += DT) stepWorld(world, [off(world)], DT);
  assert.ok(distance(stands(world), from) < RUN.still);
  for (let clock: number = 0; distance(stands(world), from) < RUN.still && clock < RUN.limit; clock += DT) stepWorld(world, [off(world)], DT);
  assert.ok(distance(stands(world), from) >= RUN.still, 'the light never came after a hero who left');
});
