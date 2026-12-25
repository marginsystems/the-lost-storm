import type { WearableDef } from '../../sim/content/types.ts';

export const BARE_SKIN: string = 'skin';
export const NETTED_SKIN: string = 'netted_skin';
export const PAINTED_NAIL: string = 'nail';

export function isBareSkin(material: string): boolean {
  return material === BARE_SKIN || material === NETTED_SKIN;
}

export function isBodyPart(material: string): boolean {
  return isBareSkin(material) || material === PAINTED_NAIL;
}

export function isFittedSkin(def: Pick<WearableDef, 'frames'>, material: string): boolean {
  return def.frames !== undefined && isBodyPart(material);
}
