import type { Content, HeroDef, RigDef } from '../sim/content/types.ts';
import { MAGE_RIG } from '../sim/mage-looks.ts';

export const CRAZYGAMES_MODE: string = 'crazygames';

export function contentForMode(content: Content, mode: string): Content {
  if (mode !== CRAZYGAMES_MODE || !content.rigs.has(MAGE_RIG)) return content;
  const rigs: Map<string, RigDef> = new Map(content.rigs);
  rigs.delete(MAGE_RIG);
  const heroes: readonly HeroDef[] = content.player.heroes.filter((hero: HeroDef): boolean => hero.rig !== MAGE_RIG);
  return { ...content, rigs, player: { ...content.player, heroes } };
}
