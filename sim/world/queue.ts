import { directionOf } from '../math.ts';
import type { Vec2 } from '../math.ts';
import { neighboursAfterView, type CrowdGrid } from './crowd-grid.ts';
import { livingGridOf, monsterFrameOf, type MonsterFrame } from './monster-index.ts';
import type { MonsterState, World } from './types.ts';

export const QUEUE = {
  squarely: 0.7,
} as const;

function gapTo(monster: MonsterState, other: MonsterState, dir: Vec2): number {
  const dx: number = other.pos.x - monster.pos.x;
  const dz: number = other.pos.z - monster.pos.z;
  const along: number = dx * dir.x + dz * dir.z;
  if (along <= 0) return Number.POSITIVE_INFINITY;
  const contact: number = monster.radius + other.radius;
  const side: number = Math.abs(dx * dir.z - dz * dir.x);
  if (side >= contact * QUEUE.squarely) return Number.POSITIVE_INFINITY;
  return Math.max(0, along - Math.sqrt(contact * contact - side * side));
}

export function roomAhead(world: World, monster: MonsterState, heading: number, stopBelow?: number): number {
  const dir: Vec2 = directionOf(heading);
  const frame: MonsterFrame | null = monsterFrameOf(world);
  let room: number = Number.POSITIVE_INFINITY;
  if (stopBelow !== undefined && frame !== null) {
    const grid: CrowdGrid | null = livingGridOf(frame, stopBelow + 3 * frame.widest);
    if (grid === null) return room;
    const near: Int32Array = neighboursAfterView(grid, monster.pos, -1);
    for (let i: number = 0; i < near.length; i += 1) {
      const index: number | undefined = near[i];
      const other: MonsterState | undefined = index === undefined ? undefined : frame.living[index];
      if (other === undefined || other === monster || !other.alive) continue;
      const gap: number = gapTo(monster, other, dir);
      if (gap < room) {
        room = gap;
        if (room < stopBelow) return room;
      }
    }
    return room;
  }
  const list: readonly MonsterState[] = frame === null ? world.monsters : frame.living;
  for (const other of list) {
    if (other === monster || !other.alive) continue;
    const gap: number = gapTo(monster, other, dir);
    if (gap < room) {
      room = gap;
      if (stopBelow !== undefined && room < stopBelow) return room;
    }
  }
  return room;
}
