import type { BodyMaterial } from '../../sim/content/types.ts';
import { momentOfEcho } from '../../sim/world/moments.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import type { Shed } from './hit-matter.ts';

export type Matter = BodyMaterial | 'storm';

const ARCS: Shed = { kind: 'streak', count: 9, colors: [0xdcebff, 0x8fb8ff, 0x5c86e8], speed: { from: 5, to: 13 }, lift: { from: 0.5, to: 5 }, life: { from: 0.14, to: 0.34 }, size: { from: 0.012, to: 0.026 }, spread: 1.1, stretch: 0.045, gravity: 3, drag: 3.4, glow: 3.2, cover: 0 };

const DRIFT: Shed = { ...ARCS, count: 7, speed: { from: 0.4, to: 1.8 }, lift: { from: 0.9, to: 2.8 }, life: { from: 0.4, to: 0.85 }, size: { from: 0.01, to: 0.02 }, spread: 1.6, stretch: 0.03, gravity: -1, drag: 2, glow: 2.6 };

const HAZE: Shed = { kind: 'puff', count: 3, colors: [0x4f74b8, 0x6f95d8], speed: { from: 0.8, to: 2.2 }, lift: { from: 0.4, to: 1.5 }, life: { from: 0.32, to: 0.65 }, size: { from: 0.16, to: 0.3 }, spread: 1, stretch: 0, gravity: -0.8, drag: 3.2, glow: 0.7, cover: 0.08 };

export const STORM_MATTER: readonly Shed[] = [ARCS, DRIFT, HAZE];

export const GIRTH = { from: 1.15, perScale: 1.2 } as const;

export function girthOf(world: Pick<World, 'monsters'>, monsterId: number): number {
  const scale: number = world.monsters.find((monster: MonsterState): boolean => monster.id === monsterId)?.def.scale ?? 1;
  return scale < GIRTH.from ? 0 : (scale - 1) * GIRTH.perScale;
}

export function matterOf(world: World, monsterId: number, missing: BodyMaterial): Matter {
  if (momentOfEcho(world, monsterId) !== null) return 'storm';
  return world.monsters.find((monster: MonsterState): boolean => monster.id === monsterId)?.def.bodyMaterial ?? missing;
}
