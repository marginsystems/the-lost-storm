import walls from '../../data/cave-walls.json' with { type: 'json' };
import type { CaveWallLook } from '../../sim/content/cave-walls.ts';
import { readCaveWalls } from '../../sim/content/cave-walls.ts';
import type { ZoneDef } from '../../sim/content/types.ts';

const LOOKS: ReadonlyMap<string, CaveWallLook> = readCaveWalls(walls);

export function caveWallLook(zone: ZoneDef): CaveWallLook | null {
  return LOOKS.get(zone.id) ?? null;
}
