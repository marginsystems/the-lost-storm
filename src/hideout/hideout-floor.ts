import { standHeight } from '../../sim/nav/climb.ts';
import type { World } from '../../sim/world/types.ts';
import type { FloorAt } from '../render/others.ts';

export function othersFloor(world: World): FloorAt {
  return (x: number, z: number): number => standHeight(world.zone, world.content.props, x, z);
}
