import type { ShorePoint, VoidShore } from '../content/story-types.ts';
import type { Vec2 } from '../math.ts';
import type { ShoreState, World } from './types.ts';

export function metresInland(world: World): number | null {
  const shore: ShoreState | null = world.shore;
  if (shore === null) return null;
  return (world.player.pos.x - shore.at.x) * shore.facing.x + (world.player.pos.z - shore.at.z) * shore.facing.z;
}

export function shoreDepth(world: World): number {
  const into: number | null = metresInland(world);
  const rules: VoidShore | null = world.zone.void?.shore ?? null;
  if (into === null || rules === null) return 0;
  return Math.min(1, Math.max(0, into / rules.thin));
}

export function fromShore(shore: ShoreState, point: ShorePoint): Vec2 {
  return { x: shore.at.x + shore.facing.z * point.x + shore.facing.x * point.z, z: shore.at.z - shore.facing.x * point.x + shore.facing.z * point.z };
}
