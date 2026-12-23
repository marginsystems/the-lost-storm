import type { Content, RarityDef, ZoneDef } from '../../sim/content/types.ts';
import type { ZoneEncounter } from '../../sim/content/story-types.ts';
import type { GroundItem } from '../../sim/world/types.ts';

export type MarkerChoice = { readonly kind: 'none' } | { readonly kind: 'bolt' } | { readonly kind: 'gold' } | { readonly kind: 'glow'; readonly color: string } | { readonly kind: 'shaft'; readonly step: number; readonly color: string };

const NONE: MarkerChoice = { kind: 'none' };
const BOLT: MarkerChoice = { kind: 'bolt' };
const GOLD: MarkerChoice = { kind: 'gold' };

export function markerFor(content: Content, zone: ZoneDef, ground: GroundItem): MarkerChoice {
  if (ground.content.kind !== 'item') return GOLD;
  if (ground.find !== null) {
    const found: string = ground.find;
    const met: ZoneEncounter | undefined = zone.void?.encounters.find((entry: ZoneEncounter): boolean => entry.id === found);
    return met?.find.type === 'item' && met.find.marker === 'bolt' ? BOLT : NONE;
  }
  const rarityId: string = ground.content.item.rarity;
  const rarity: RarityDef | undefined = content.rarities.find((entry: RarityDef): boolean => entry.id === rarityId);
  if (rarity === undefined) return NONE;
  switch (rarity.marker) {
    case 'none':
      return NONE;
    case 'glow':
      return { kind: 'glow', color: rarity.color };
    case 'shaft':
      break;
  }
  return { kind: 'shaft', step: content.rarities.filter((entry: RarityDef): boolean => entry.marker === 'shaft').indexOf(rarity), color: rarity.color };
}
