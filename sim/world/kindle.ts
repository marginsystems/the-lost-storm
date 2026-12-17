import type { AreaDelivery, AreaKindle } from '../content/shape-types.ts';
import type { SkillDef } from '../content/types.ts';
import type { ReadonlyVec2, Vec2 } from '../math.ts';
import { leftBehind } from '../powers.ts';
import { areaOf } from './areas.ts';
import type { ProjectileState } from './delivery-types.ts';
import { crossesWall } from './walls.ts';
import type { AreaState, World } from './types.ts';

export const KINDLE = {
  delay: 0.02,
  sample: 0.25,
  apart: 3,
} as const;

interface Kindling {
  readonly area: AreaState;
  readonly kindle: AreaKindle;
}

function kindlingOf(world: World, ownerId: number): Kindling[] {
  return world.areas.flatMap((area: AreaState): Kindling[] => {
    const kindle: AreaKindle | undefined = areaOf(area.skill)?.kindle;
    return kindle !== undefined && area.ownerId === ownerId && area.reach > 0 && area.timeLeft > 0 ? [{ area, kindle }] : [];
  });
}

function erupt(world: World, wall: Kindling, at: ReadonlyVec2): void {
  const burst: SkillDef | undefined = world.content.skills.get(wall.kindle.burst);
  if (burst === undefined) return;
  const offence = wall.area.offence;
  world.echoes.push({ ownerId: offence.sourceId, ...offence, skill: leftBehind(world, offence.sourceId, wall.area.skill, burst), origin: { x: at.x, z: at.z }, direction: { x: wall.area.toward.x, z: wall.area.toward.z }, target: null, follows: false, timeLeft: KINDLE.delay });
}

function nearestOnWall(area: AreaState, pos: ReadonlyVec2): Vec2 {
  const along: number = Math.min(area.reach, Math.max(0, (pos.x - area.pos.x) * area.toward.x + (pos.z - area.pos.z) * area.toward.z));
  return { x: area.pos.x + area.toward.x * along, z: area.pos.z + area.toward.z * along };
}

function segmentGap(a: AreaState, b: AreaState): { readonly gap: number; readonly at: Vec2 } {
  const samples: number = Math.max(2, Math.ceil(b.reach / KINDLE.sample) + 1);
  let best: { gap: number; at: Vec2 } = { gap: Infinity, at: nearestOnWall(a, b.pos) };
  for (let index: number = 0; index < samples; index += 1) {
    const share: number = b.reach === 0 ? 0 : (index / (samples - 1)) * b.reach;
    const point: Vec2 = { x: b.pos.x + b.toward.x * share, z: b.pos.z + b.toward.z * share };
    const on: Vec2 = nearestOnWall(a, point);
    const gap: number = Math.hypot(point.x - on.x, point.z - on.z);
    if (gap < best.gap) best = { gap, at: on };
  }
  return best;
}

export function kindleUnder(world: World, opened: AreaState): void {
  const delivery: AreaDelivery | null = areaOf(opened.skill);
  if (delivery === null || delivery.kindle !== undefined) return;
  const erupted: Vec2[] = [];
  for (const wall of kindlingOf(world, opened.ownerId)) {
    const wallRadius: number = areaOf(wall.area.skill)?.radius ?? 0;
    const touch: { readonly gap: number; readonly at: Vec2 } = segmentGap(wall.area, opened);
    if (touch.gap > delivery.radius + wallRadius || erupted.some((at: Vec2): boolean => Math.hypot(at.x - touch.at.x, at.z - touch.at.z) < KINDLE.apart)) continue;
    erupted.push(touch.at);
    erupt(world, wall, touch.at);
  }
}

export function kindleCrossing(world: World, projectile: ProjectileState, was: ReadonlyVec2): void {
  if (projectile.echo) return;
  const radius: number = projectile.skill.delivery.type === 'projectile' ? projectile.skill.delivery.radius : 0;
  if ((projectile.kindledBy ?? []).length > 0) return;
  for (const wall of kindlingOf(world, projectile.ownerId)) {
    if (!crossesWall(wall.area, was, projectile.pos, radius)) continue;
    projectile.kindledBy = [wall.area.id];
    projectile.damagePercent = (1 + projectile.damagePercent) * (1 + wall.kindle.damagePercent) - 1;
    erupt(world, wall, nearestOnWall(wall.area, projectile.pos));
    return;
  }
}
