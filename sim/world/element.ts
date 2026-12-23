import type { BossAffinity, BossDef } from '../content/boss-types.ts';
import type { MonsterElement } from '../content/combat-types.ts';
import type { DamageType, ResistanceRules, SkillElement, StatBlock } from '../content/types.ts';
import { damageTakenScale } from '../stats.ts';
import type { Actor } from './types.ts';

export function elementOf(actor: Actor | null): MonsterElement | null {
  return actor?.kind === 'monster' ? actor.def.element : null;
}

export function heroTaken(stats: StatBlock, type: DamageType, element: MonsterElement | null, rules: ResistanceRules, stormTier: number, level: number): number {
  const own: number = damageTakenScale(stats, type, rules, stormTier, level);
  if (element === null) return own;
  return own * (1 - element.share) + damageTakenScale(stats, element.type, rules, stormTier, level) * element.share;
}

export function monsterTaken(element: MonsterElement | null, type: DamageType): number {
  return element !== null && element.type === type ? 1 - element.resist : 1;
}

export function elementTaken(affinity: BossAffinity, element: SkillElement): number {
  if (element === affinity.resists) return 1 - affinity.resist;
  return element === affinity.weakTo ? 1 + affinity.weakness : 1;
}

export function affinityTaken(boss: BossDef | null, element: SkillElement): number {
  return boss === null ? 1 : elementTaken(boss.affinity, element);
}
