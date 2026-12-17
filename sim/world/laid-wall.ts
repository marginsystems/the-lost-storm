import type { SkillTrail } from '../content/combat-types.ts';
import type { SkillDef } from '../content/types.ts';
import type { ReadonlyVec2, Vec2 } from '../math.ts';
import { leftBehind } from '../powers.ts';
import { placeArea } from './areas.ts';
import { offenceOf } from './combat.ts';
import { isSolid } from '../nav/grid.ts';
import { sameFloor } from './floors.ts';
import { beamEnd } from './shapes.ts';
import type { Actor, AreaState, World } from './types.ts';

export const LAID_WALL = {
  shortest: 0.05,
} as const;

function ownWalls(world: World, actor: Actor, laidBy: string): AreaState[] {
  return world.areas.filter((area: AreaState): boolean => area.ownerId === actor.id && area.laidBy === laidBy && area.timeLeft > 0);
}

export function piecesPerWall(trail: SkillTrail): number {
  return 2 * Math.ceil(trail.span / 2 / trail.every);
}

function makeRoom(world: World, actor: Actor, skill: SkillDef, trail: SkillTrail): void {
  const laid: AreaState[] = ownWalls(world, actor, skill.id);
  const spare: number = laid.length + piecesPerWall(trail) - trail.limit;
  for (const area of laid.slice(0, Math.max(0, spare))) area.timeLeft = 0;
}

function layHalf(world: World, actor: Actor, laidBy: string, piece: SkillDef, centre: ReadonlyVec2, toward: ReadonlyVec2, trail: SkillTrail): void {
  let at: Vec2 = { x: centre.x, z: centre.z };
  let left: number = trail.span / 2;
  while (left > LAID_WALL.shortest) {
    const clear: number = beamEnd(world, at, toward, Math.min(trail.every, left));
    if (clear < LAID_WALL.shortest) return;
    const placed: AreaState | null = placeArea(world, offenceOf(actor), piece, at, toward, clear);
    if (placed === null || placed.reach < LAID_WALL.shortest) return;
    placed.laidBy = laidBy;
    at = { x: at.x + toward.x * placed.reach, z: at.z + toward.z * placed.reach };
    left -= placed.reach;
    if (placed.reach < Math.min(trail.every, left + placed.reach) - LAID_WALL.shortest) return;
  }
}

function wallCentre(world: World, actor: Actor, aim: ReadonlyVec2, forward: ReadonlyVec2, range: number): Vec2 {
  const wanted: number = Math.min(range, Math.hypot(aim.x - actor.pos.x, aim.z - actor.pos.z));
  const reached: Vec2 = { x: actor.pos.x + forward.x * wanted, z: actor.pos.z + forward.z * wanted };
  if (!isSolid(world.grid, reached.x, reached.z) && sameFloor(world, actor.pos, reached)) return reached;
  const clear: number = beamEnd(world, actor.pos, forward, wanted);
  return { x: actor.pos.x + forward.x * clear, z: actor.pos.z + forward.z * clear };
}

export function layWallAcross(world: World, actor: Actor, skill: SkillDef, centre: ReadonlyVec2, aim: ReadonlyVec2): void {
  const trail: SkillTrail | null = skill.trail;
  if (trail?.from !== 'across') return;
  const left: SkillDef | undefined = world.content.skills.get(trail.skill);
  if (left === undefined) return;
  const piece: SkillDef = leftBehind(world, actor.id, skill, left);
  const gap: number = Math.hypot(aim.x, aim.z);
  const forward: Vec2 = gap > 0 ? { x: aim.x / gap, z: aim.z / gap } : { x: 0, z: 1 };
  const middle: Vec2 = wallCentre(world, actor, centre, forward, trail.range);
  makeRoom(world, actor, skill, trail);
  layHalf(world, actor, skill.id, piece, middle, { x: -forward.z, z: forward.x }, trail);
  layHalf(world, actor, skill.id, piece, middle, { x: forward.z, z: -forward.x }, trail);
}
