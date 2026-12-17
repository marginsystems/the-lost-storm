import type { BossDef } from '../content/boss-types.ts';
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

export function affinityTaken(boss: BossDef | null, element: SkillElement): number {
  if (boss === null) return 1;
  if (element === boss.affinity.resists) return 1 - boss.affinity.resist;
  return element === boss.affinity.weakTo ? 1 + boss.affinity.weakness : 1;
}
