import type { AreaIgnite } from '../content/shape-types.ts';
import type { SkillDef } from '../content/types.ts';
import { skillMatches } from '../powers.ts';
import { surrounds } from './aura.ts';
import { stokeHeat } from './stoke.ts';
import type { Actor, World } from './types.ts';

export function kindledBurn(world: World, striker: Actor | null, target: Actor, struck: SkillDef): SkillDef | null {
  if (striker?.kind !== 'player') return null;
  let hottest: SkillDef | null = null;
  let most: number = 0;
  for (const area of world.areas) {
    const { delivery, burn } = area.skill;
    if (delivery.type !== 'area' || burn === null || delivery.ignites === undefined || area.ownerId !== striker.id) continue;
    const lit: AreaIgnite | undefined = delivery.ignites.find((entry: AreaIgnite): boolean => entry.weapon === striker.wielding && skillMatches(world.content, entry.target, struck));
    if (lit === undefined || !surrounds(world, area, target)) continue;
    const share: number = lit.share * (1 + stokeHeat(delivery, area.pulses));
    if (share <= most) continue;
    most = share;
    hottest = { ...area.skill, burn: { ...burn, share } };
  }
  return hottest;
}
