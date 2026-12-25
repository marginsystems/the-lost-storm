import type { ZoneAmbience } from '../../sim/content/ambience-types.ts';
import type { ZoneDef } from '../../sim/content/types.ts';
import { caveWallLook } from './cave-wall-look.ts';

export const CAVE_MIST = { lit: 0.02 } as const;

export function zoneAmbience(zone: ZoneDef): ZoneAmbience {
  const { ambience } = zone;
  if (ambience.haze.lit > 0 || caveWallLook(zone) === null) return ambience;
  return { ...ambience, haze: { ...ambience.haze, lit: CAVE_MIST.lit } };
}
