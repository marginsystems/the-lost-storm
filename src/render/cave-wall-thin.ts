import type { ZoneDef } from '../../sim/content/types.ts';
import { isFloorCell } from '../../sim/nav/layout.ts';
import type { OutlinePoint } from './cave-wall-outline.ts';

export const FLOOR_SEARCH = { step: 0.5, reach: 10 } as const;
export const THIN_ROCK = { at: 4, from: 5, to: 10, shade: 0.5, along: 2.5 } as const;

export function smooth(from: number, to: number, value: number): number {
  const t: number = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

export function floorHere(zone: ZoneDef, x: number, z: number): boolean {
  return isFloorCell(zone, Math.floor(x / zone.cellSize), Math.floor(z / zone.cellSize));
}

export function floorAlong(zone: ZoneDef, x: number, z: number, dx: number, dz: number): number {
  for (let reach: number = FLOOR_SEARCH.step; reach < FLOOR_SEARCH.reach; reach += FLOOR_SEARCH.step) {
    if (floorHere(zone, x + dx * reach, z + dz * reach)) return reach;
  }
  return FLOOR_SEARCH.reach;
}

export function floorUpScreen(zone: ZoneDef, x: number, z: number): number {
  return floorHere(zone, x, z) ? 0 : floorAlong(zone, x, z, -Math.SQRT1_2, -Math.SQRT1_2);
}

export function rockBehind(zone: ZoneDef, at: OutlinePoint, near: number): number {
  const behind: number = floorUpScreen(zone, at.x + at.outX * THIN_ROCK.at, at.z + at.outZ * THIN_ROCK.at);
  return behind + (FLOOR_SEARCH.reach - behind) * near;
}

export function thinShade(behind: number): number {
  return THIN_ROCK.shade * (1 - smooth(THIN_ROCK.from, THIN_ROCK.to, behind));
}
