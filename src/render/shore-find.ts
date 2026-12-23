import { Vector3 } from 'three';
import type { ReadonlyVec2 } from '../../sim/math.ts';

export const SHORE_FIND = {
  open: 0.9,
  close: 1.8,
  same: 0.05,
} as const;

export interface FindLight {
  readonly shown: Vector3;
}

export function createFindLight(): FindLight {
  return { shown: new Vector3() };
}

export function stepFindLight(light: FindLight, find: ReadonlyVec2 | null, dt: number): void {
  const { shown } = light;
  if (find !== null && shown.z === 0) shown.set(find.x, find.z, 0);
  const here: boolean = find !== null && Math.hypot(find.x - shown.x, find.z - shown.y) <= SHORE_FIND.same;
  shown.z = here ? Math.min(1, shown.z + dt * SHORE_FIND.open) : Math.max(0, shown.z - dt * SHORE_FIND.close);
}
