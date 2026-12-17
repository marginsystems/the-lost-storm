import type { ZoneNpc } from '../content/types.ts';

export const NPC_SPOTS = {
  apart: 1.5,
} as const;

export function onePerSpot(placements: readonly ZoneNpc[]): ZoneNpc[] {
  const kept: ZoneNpc[] = [];
  for (const placed of placements) {
    if (kept.some((other: ZoneNpc): boolean => Math.hypot(placed.x - other.x, placed.z - other.z) < NPC_SPOTS.apart)) continue;
    kept.push(placed);
  }
  return kept;
}
