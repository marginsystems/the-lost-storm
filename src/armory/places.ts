import type { Content, DropLean, ItemBaseDef, ZoneDef } from '../../sim/content/types.ts';
import { leanedWeight } from '../../sim/items.ts';

function reaches(content: Content, base: ItemBaseDef, lean: DropLean): boolean {
  return lean.zones.some((id: string): boolean => {
    const zone: ZoneDef | undefined = content.zones.get(id);
    return zone !== undefined && Math.max(zone.level, zone.levelUpTo) >= base.minLevel;
  });
}

export function placesOf(content: Content, base: ItemBaseDef): string[] {
  if (!content.leaning) return [];
  return content.leans.filter((lean: DropLean): boolean => leanedWeight(content, base, lean) > base.dropWeight && reaches(content, base, lean)).map((lean: DropLean): string => lean.name);
}
