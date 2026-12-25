import type { Buffered } from './press-buffer.ts';
import type { VoidShore, ZoneVoid } from '../content/story-types.ts';
import type { Vec2 } from '../math.ts';
import { distance } from '../math.ts';
import { clearFinds, stepEncounters } from './encounters.ts';
import { moveExit } from './exits.ts';
import { EXPLORE, shiftExplored } from './exploration.ts';
import { shiftMoments } from './moments.ts';
import { partyMembers } from './party.ts';
import { lowerShore, raiseShore } from './shore-props.ts';
import { SHORE_COMES, shoreComes, shoreDue, strayedFromShore } from './shore-early.ts';
import type { Command, Intent, PlayerState, World } from './types.ts';
import { stepWake } from './wake.ts';

const VOID_WALK = { settles: 1.5 } as const;

function moved(point: Vec2, by: Vec2): Vec2 {
  return { x: point.x + by.x, z: point.z + by.z };
}

function shiftedIntent(intent: Intent, by: Vec2): Intent {
  return intent.type === 'move' ? { type: 'move', dest: moved(intent.dest, by) } : intent;
}

function shiftedPress(press: Buffered | null, by: Vec2): Buffered | null {
  if (press === null) return null;
  const command: Command = press.command;
  return command.type === 'move' || command.type === 'walk' ? { ...press, command: { ...command, dest: moved(command.dest, by) } } : press;
}

function shiftHero(player: PlayerState, by: Vec2): void {
  player.pos = moved(player.pos, by);
  player.path = player.path.map((point: Vec2): Vec2 => moved(point, by));
  player.intent = shiftedIntent(player.intent, by);
  player.buffered = { ...player.buffered, move: shiftedPress(player.buffered.move, by) };
}

export function shiftWorld(world: World, by: Vec2): void {
  for (const hero of partyMembers(world)) shiftHero(hero, by);
  for (const ground of world.ground) {
    ground.pos = moved(ground.pos, by);
    ground.from = moved(ground.from, by);
  }
  for (const state of world.encounters) if (state.pos !== null) state.pos = moved(state.pos, by);
  lowerShore(world);
  if (world.shore !== null) world.shore = { ...world.shore, at: moved(world.shore.at, by) };
  for (const exit of world.zone.exits) moveExit(world, exit.id, moved(exit, by));
  shiftMoments(world, by);
  for (const hero of partyMembers(world)) shiftExplored(world, by, hero);
  world.trail = moved(world.trail, by);
  world.shift = moved(world.shift, by);
  raiseShore(world);
}

function placeShore(world: World, rules: ZoneVoid): void {
  const shore: VoidShore | null = rules.shore;
  if (shore === null || world.shore !== null || world.wake !== null || !shoreDue(world, shore)) return;
  const facing: Vec2 = { x: world.heading.x, z: world.heading.z };
  const came: boolean = shoreComes(world, shore);
  const ahead: number = came ? SHORE_COMES.ahead : shore.ahead;
  world.shore = { at: { x: world.player.pos.x + facing.x * ahead, z: world.player.pos.z + facing.z * ahead }, facing, returned: false, came };
}

function leaveShore(world: World, rules: ZoneVoid): void {
  if (!strayedFromShore(world, rules)) return;
  lowerShore(world);
  world.shore = null;
  world.voidWalked = 0;
  world.voidWaited = 0;
}

function steer(world: World, rules: ZoneVoid, dt: number): number {
  const pos: Vec2 = world.player.pos;
  const travelled: number = distance(pos, world.trail);
  if (travelled > 0) {
    const blend: number = world.voidWalked < VOID_WALK.settles ? 1 : 1 - Math.exp(-rules.heading * dt);
    const x: number = world.heading.x + ((pos.x - world.trail.x) / travelled - world.heading.x) * blend;
    const z: number = world.heading.z + ((pos.z - world.trail.z) / travelled - world.heading.z) * blend;
    const size: number = Math.hypot(x, z);
    if (size > 0) world.heading = { x: x / size, z: z / size };
  }
  world.trail = { x: pos.x, z: pos.z };
  world.voidWalked += travelled;
  world.voidWaited = travelled > 0 || world.wake !== null ? 0 : world.voidWaited + dt;
  return travelled;
}

export function stepVoid(world: World, dt: number): void {
  stepWake(world, dt);
  const rules: ZoneVoid | null = world.zone.void;
  if (rules === null) return;
  const zone: string = world.zone.id;
  stepEncounters(world, rules, steer(world, rules, dt), dt);
  leaveShore(world, rules);
  placeShore(world, rules);
  if (world.shore !== null && world.shoreBlocks === null) {
    raiseShore(world);
    clearFinds(world);
  }
  if (world.zone.id !== zone) return;
  const home: Vec2 = world.zone.playerStart;
  const offX: number = world.player.pos.x - home.x;
  const offZ: number = world.player.pos.z - home.z;
  const reach: number = rules.span / 2;
  if (Math.abs(offX) > reach || Math.abs(offZ) > reach) shiftWorld(world, { x: -Math.round(offX / EXPLORE.cellSize) * EXPLORE.cellSize, z: -Math.round(offZ / EXPLORE.cellSize) * EXPLORE.cellSize });
}
