import { Vector2 } from 'three';
import type { Vec2 } from '../sim/math.ts';
import type { RoadSight } from '../sim/world/road-bolts.ts';
import type { ElementSize } from './render/element-size.ts';
import type { IsoCamera } from './render/iso-camera.ts';

export const ROAD_SIGHT = {
  side: 0.06,
  top: 0.06,
  bottom: 0.2,
} as const;

export interface RoadSightDeps {
  readonly camera: Pick<IsoCamera, 'project'>;
  readonly screen: ElementSize;
  readonly floor: (x: number, z: number) => number;
}

export function createRoadSight(deps: RoadSightDeps): RoadSight {
  const at: Vector2 = new Vector2();
  return (spot: Vec2): boolean => {
    const { width, height } = deps.screen;
    if (!deps.camera.project(spot.x, deps.floor(spot.x, spot.z), spot.z, at)) return false;
    return at.x >= width * ROAD_SIGHT.side && at.x <= width * (1 - ROAD_SIGHT.side) && at.y >= height * ROAD_SIGHT.top && at.y <= height * (1 - ROAD_SIGHT.bottom);
  };
}
