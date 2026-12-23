import type { ReadonlyVec2, Vec2 } from '../../sim/math.ts';
import { distance } from '../../sim/math.ts';
import type { World } from '../../sim/world/types.ts';

export const SHORE_PLACE = {
  moved: 1,
  gone: 0.02,
} as const;

export interface ShorePlace {
  readonly at: ReadonlyVec2;
  readonly facing: ReadonlyVec2;
}

export function wantedPlace(world: World): ShorePlace | null {
  return world.shore === null ? null : { at: { x: world.shore.at.x - world.shift.x, z: world.shore.at.z - world.shift.z }, facing: world.shore.facing };
}

export function toShore(place: ShorePlace, at: ReadonlyVec2): Vec2 {
  const x: number = at.x - place.at.x;
  const z: number = at.z - place.at.z;
  return { x: x * place.facing.z - z * place.facing.x, z: x * place.facing.x + z * place.facing.z };
}

export function samePlace(one: ShorePlace | null, other: ShorePlace | null): boolean {
  if (one === null || other === null) return one === other;
  return distance(one.at, other.at) <= SHORE_PLACE.moved;
}

export function placeToDraw(drawn: ShorePlace | null, wanted: ShorePlace | null, share: number): ShorePlace | null {
  return drawn !== null && share > SHORE_PLACE.gone && !samePlace(drawn, wanted) ? drawn : wanted;
}
