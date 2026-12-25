import type { ZoneEncounter } from '../../sim/content/story-types.ts';
import type { ZoneDef, ZoneExit } from '../../sim/content/types.ts';
import type { ReadonlyVec2 } from '../../sim/math.ts';

export interface WayLight {
  readonly exit: string;
  readonly at: ReadonlyVec2;
  readonly burns: boolean;
}

export function wayComing(exit: string, light: WayLight | null): boolean {
  return light?.exit === exit && !light.burns;
}

export function wayDark(zone: ZoneDef, exit: string, light: WayLight | null): boolean {
  if (light?.exit === exit) return !light.burns;
  return zone.void?.encounters.some((met: ZoneEncounter): boolean => met.find.type === 'exit' && met.find.exit === exit) ?? false;
}

export function wayPlace(exit: ZoneExit, light: WayLight | null): ReadonlyVec2 {
  return light?.exit === exit.id ? light.at : exit;
}

export function onlyExitsMoved(before: ZoneDef, after: ZoneDef): boolean {
  if (before === after || after.void === null || before.id !== after.id || before.props !== after.props || before.waypoint !== after.waypoint || before.exits.length !== after.exits.length) return false;
  return after.exits.every((exit: ZoneExit, index: number): boolean => {
    const was: ZoneExit | undefined = before.exits[index];
    return was?.id === exit.id && was.to === exit.to && was.label === exit.label && was.requires === exit.requires;
  });
}
