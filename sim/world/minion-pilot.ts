import type { MinionPilotKind } from '../content/minion-types.ts';
import type { Vec2 } from '../math.ts';
import { DEGREES_TO_RADIANS, directionOf, distance, facingOf } from '../math.ts';
import { lineWalkable } from '../nav/grid.ts';
import { targetsOf } from './combat.ts';
import { sameFloor } from './floors.ts';
import { findHero } from './heroes.ts';
import type { MinionOrder, MinionState } from './minion-types.ts';
import type { Actor, PlayerState, World } from './types.ts';

export const HUNT = {
  crowding: 2.5,
  ringDegrees: 70,
  ringBack: 1.6,
  ringStep: 0.9,
  ringOpen: 0.5,
  settle: 0.7,
  stroll: 1.65,
  strollRange: 5,
  visitPause: 5.3,
  visitStagger: 1.15,
  visitDrift: 0.4,
  visitTurn: 0.17,
  visitSettle: 0.14,
  visitOffsets: [
    { x: -2.65, z: 1.65 },
    { x: -2.3, z: -0.25 },
    { x: -0.25, z: -2.3 },
    { x: 1.65, z: -2.65 },
  ],
} as const;

export type MinionPilot = (world: World, minion: MinionState) => MinionOrder;

function owns(owner: PlayerState, minion: MinionState, target: Actor): boolean {
  return distance(owner.pos, target.pos) <= minion.def.leash;
}

function hunted(world: World, minion: MinionState, target: Actor): number {
  return world.minions.filter((other: MinionState): boolean => other !== minion && other.ownerId === minion.ownerId && other.timeLeft > 0 && other.targetId === target.id).length;
}

function huntable(world: World, owner: PlayerState, minion: MinionState): Actor[] {
  return targetsOf(world, { sourceId: owner.id, faction: null }).filter((target: Actor): boolean => owns(owner, minion, target) && distance(minion.pos, target.pos) <= minion.def.sight && sameFloor(world, minion.pos, target.pos));
}

function chosen(world: World, owner: PlayerState, minion: MinionState, foes: readonly Actor[]): Actor | null {
  const held: Actor | undefined = foes.find((target: Actor): boolean => target.id === minion.targetId);
  if (held !== undefined) return held;
  let best: Actor | null = null;
  let bestScore: number = Number.POSITIVE_INFINITY;
  for (const target of foes) {
    const score: number = distance(minion.pos, target.pos) + HUNT.crowding * hunted(world, minion, target);
    if (score < bestScore) {
      best = target;
      bestScore = score;
    }
  }
  return owner.alive ? best : null;
}

export function ringSpot(owner: PlayerState, slot: number): Vec2 {
  const side: number = slot % 2 === 0 ? 1 : -1;
  const rank: number = Math.floor(slot / 2);
  const angle: number = owner.facing + Math.PI + side * (HUNT.ringDegrees * DEGREES_TO_RADIANS) * (HUNT.ringOpen + rank * HUNT.ringOpen);
  const reach: number = HUNT.ringBack + rank * HUNT.ringStep;
  const toward: Vec2 = directionOf(angle);
  return { x: owner.pos.x + toward.x * reach, z: owner.pos.z + toward.z * reach };
}

export function huntPilot(world: World, minion: MinionState): MinionOrder {
  const owner: PlayerState | null = findHero(world, minion.ownerId);
  if (owner === null) return { type: 'hold', facing: null };
  const target: Actor | null = chosen(world, owner, minion, huntable(world, owner, minion));
  if (target !== null) {
    if (distance(minion.pos, target.pos) <= minion.def.reach + target.radius) return { type: 'strike', targetId: target.id };
    return { type: 'move', to: { x: target.pos.x, z: target.pos.z }, targetId: target.id };
  }
  const offset = minion.companyHome === world.zone.id ? HUNT.visitOffsets[minion.member] : undefined;
  if (offset !== undefined) {
    const stop: number = Math.floor((minion.age + minion.member * HUNT.visitStagger) / HUNT.visitPause);
    const reach: number = stop % 2 === 0 ? 1 : 1 + HUNT.visitDrift;
    const turn: number = Math.sin(stop + minion.member) * HUNT.visitTurn;
    const to: Vec2 = {
      x: owner.pos.x + offset.x * reach - offset.z * turn,
      z: owner.pos.z + offset.z * reach + offset.x * turn,
    };
    if (lineWalkable(world.grid, owner.pos, to) && sameFloor(world, owner.pos, to) && lineWalkable(world.grid, minion.pos, to)) {
      if (distance(minion.pos, to) > HUNT.visitSettle) return { type: 'move', to, targetId: null };
      if (stop % 2 !== 0) return { type: 'hold', facing: null };
      return { type: 'hold', facing: facingOf({ x: owner.pos.x - minion.pos.x, z: owner.pos.z - minion.pos.z }) };
    }
  }
  const spot: Vec2 = ringSpot(owner, minion.slot);
  if (distance(minion.pos, spot) > HUNT.settle) return { type: 'move', to: spot, targetId: null };
  return { type: 'hold', facing: facingOf({ x: minion.pos.x - owner.pos.x, z: minion.pos.z - owner.pos.z }) };
}

export function pilotFor(kind: MinionPilotKind): MinionPilot {
  const pilots: Readonly<Record<MinionPilotKind, MinionPilot>> = { hunt: huntPilot };
  return pilots[kind];
}
