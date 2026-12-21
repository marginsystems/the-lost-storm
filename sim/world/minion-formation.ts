import type { ReadonlyVec2, Vec2 } from '../math.ts';
import { directionOf, distance, facingOf } from '../math.ts';
import { lineWalkable, moveWithCollision } from '../nav/grid.ts';
import { sameFloor } from './floors.ts';
import type { MinionState } from './minion-types.ts';
import type { Actor, World } from './types.ts';

export const FORMATION = {
  recall: 10,
  blink: 2.5,
  arrival: 1.65,
  rings: [1, 0.65, 1.45],
  spokes: 12,
  slotAngle: 2.399963,
  spacing: 1.35,
  passCount: 3,
  approach: 0.72,
  flank: 0.58,
  guardTime: 1.3,
  guardRange: 4.5,
} as const;

function landing(world: World, owner: Actor, fighter: MinionState): Vec2 {
  const base: number = owner.facing + Math.PI + fighter.slot * FORMATION.slotAngle;
  for (const ring of FORMATION.rings) {
    for (let i: number = 0; i < FORMATION.spokes; i += 1) {
      const dir: Vec2 = directionOf(base + i * Math.PI * 2 / FORMATION.spokes);
      const point: Vec2 = { x: owner.pos.x + dir.x * FORMATION.arrival * ring, z: owner.pos.z + dir.z * FORMATION.arrival * ring };
      if (!lineWalkable(world.grid, owner.pos, point) || !sameFloor(world, owner.pos, point)) continue;
      if (world.minions.some((other: MinionState): boolean => other !== fighter && other.timeLeft > 0 && distance(other.pos, point) < (fighter.def.radius + other.def.radius) * FORMATION.spacing)) continue;
      if (world.monsters.some((foe): boolean => foe.alive && distance(foe.pos, point) < foe.radius + fighter.def.radius)) continue;
      return point;
    }
  }
  return { ...owner.pos };
}

export function regroup(world: World, owner: Actor, fighter: MinionState): void {
  fighter.pos = landing(world, owner, fighter);
  fighter.facing = owner.facing;
  fighter.moving = false;
  fighter.targetId = null;
  fighter.strikeLeft = 0;
  fighter.actionLeft = 0;
  fighter.recalledAt = world.time;
}

export function followBlink(world: World, owner: Actor, from: ReadonlyVec2): void {
  if (distance(from, owner.pos) < FORMATION.blink) return;
  for (const fighter of world.minions) {
    if (fighter.ownerId === owner.id && fighter.timeLeft > 0) regroup(world, owner, fighter);
  }
}

export function approach(world: World, fighter: MinionState, target: Actor): ReadonlyVec2 {
  const angle: number = facingOf({ x: fighter.pos.x - target.pos.x, z: fighter.pos.z - target.pos.z });
  const side: number = fighter.slot % 2 === 0 ? 1 : -1;
  const direction: Vec2 = directionOf(angle + side * FORMATION.flank);
  const span: number = ((fighter.technique ?? fighter.def).reach + target.radius) * FORMATION.approach;
  const to: Vec2 = { x: target.pos.x + direction.x * span, z: target.pos.z + direction.z * span };
  return lineWalkable(world.grid, fighter.pos, to) && sameFloor(world, fighter.pos, to) ? to : target.pos;
}

export function separateMinions(world: World): void {
  for (let pass: number = 0; pass < FORMATION.passCount; pass += 1) {
    let crowded: boolean = false;
    for (const a of world.minions) {
      if (a.timeLeft <= 0) continue;
      for (const b of world.minions) {
        if (b.id <= a.id || b.timeLeft <= 0 || b.ownerId !== a.ownerId) continue;
        const gap: number = distance(a.pos, b.pos);
        const overlap: number = (a.def.radius + b.def.radius) * FORMATION.spacing - gap;
        if (overlap <= 0 || !sameFloor(world, a.pos, b.pos)) continue;
        const axis: Vec2 = gap === 0 ? directionOf(a.slot * FORMATION.slotAngle) : { x: (a.pos.x - b.pos.x) / gap, z: (a.pos.z - b.pos.z) / gap };
        const push: number = Math.min(overlap / 2, a.def.radius / 2, b.def.radius / 2);
        const shift = a.companyHome === undefined || b.companyHome === undefined || a.moving === b.moving ? 0 : a.moving ? 1 : -1;
        if (shift !== -1) moveWithCollision(world.grid, a.pos, axis.x * push * (1 + shift), axis.z * push * (1 + shift));
        if (shift !== 1) moveWithCollision(world.grid, b.pos, -axis.x * push * (1 - shift), -axis.z * push * (1 - shift));
        crowded = true;
      }
    }
    if (!crowded) return;
  }
}
