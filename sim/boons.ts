import type { Content, FlagCondition, PlayerBoonDef, StatMod } from './content/types.ts';

function flagHolds(condition: FlagCondition, flags: Readonly<Record<string, string>>): boolean {
  const held: boolean = condition.is === null ? flags[condition.flag] !== undefined : flags[condition.flag] === condition.is;
  return held !== condition.not;
}

export function boonActive(boon: PlayerBoonDef, flags: Readonly<Record<string, string>> | undefined): boolean {
  if (flags === undefined) return false;
  return boon.when.every((condition: FlagCondition): boolean => flagHolds(condition, flags));
}

export function activeBoons(content: Content, flags: Readonly<Record<string, string>> | undefined): PlayerBoonDef[] {
  if (flags === undefined || content.player.boons.length === 0) return [];
  return content.player.boons.filter((boon: PlayerBoonDef): boolean => boonActive(boon, flags));
}

export function boonStatMods(content: Content, flags: Readonly<Record<string, string>> | undefined): StatMod[] {
  return activeBoons(content, flags).flatMap((boon: PlayerBoonDef): readonly StatMod[] => boon.statMods);
}

export function boonLegendaryWeight(content: Content, flags: Readonly<Record<string, string>> | undefined): number {
  return activeBoons(content, flags).reduce((weight: number, boon: PlayerBoonDef): number => weight * boon.legendaryWeight, 1);
}

export function boonTouches(content: Content, keys: readonly string[]): boolean {
  if (keys.length === 0 || content.player.boons.length === 0) return false;
  return content.player.boons.some((boon: PlayerBoonDef): boolean => boon.when.some((condition: FlagCondition): boolean => keys.includes(condition.flag)));
}
