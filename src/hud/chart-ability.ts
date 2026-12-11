import type { Content, SkillCategory, SkillDef, SkillTreeNodeDef } from '../../sim/content/types.ts';
import type { SkillProgress } from '../../sim/stats.ts';
import { cooldownAtLevel } from '../../sim/stats.ts';
import { placeLearned } from '../../sim/skill-book.ts';
import { key, t } from '../../sim/text/translate.ts';

export const CATEGORY_NAMES: Readonly<Record<SkillCategory, string>> = {
  none: '',
  area: key('Area'),
  single: key('Single target'),
  chain: key('Chain'),
  charged: key('Charged'),
  mark: key('Mark'),
  movement: key('Movement'),
  defence: key('Defence'),
  channel: key('Channel'),
  lasting: key('Lasting'),
  melee: key('Melee'),
  root: key('Root'),
  revive: key('Revive'),
};

export function categoryName(category: SkillCategory): string {
  const name: string = CATEGORY_NAMES[category];
  return name === '' ? '' : t(name);
}

export interface AbilityCard {
  readonly skill: SkillDef;
  readonly tags: string;
  readonly cost: string;
  readonly slot: number | null;
}

export function damageWord(skill: SkillDef): string {
  const weapon: boolean = skill.damage.weaponPercent > 0;
  const storm: boolean = skill.damage.flatMax > 0;
  if (weapon && storm) return t('Weapon and storm damage');
  if (weapon) return t('Weapon damage');
  if (storm) return t('Storm damage');
  return t('No damage');
}

export function costWords(skill: SkillDef, cooldown: number = skill.cooldown): string {
  const seconds: number = Number(cooldown.toFixed(1));
  if (skill.manaCost > 0) return cooldown > 0 ? t('{mana} mana · {seconds}s cooldown', { mana: skill.manaCost, seconds }) : t('{mana} mana', { mana: skill.manaCost });
  return cooldown > 0 ? t('No mana · {seconds}s cooldown', { seconds }) : t('No mana');
}

export function abilityCard(content: Content, node: SkillTreeNodeDef, bar: readonly (string | null)[], hero?: SkillProgress): AbilityCard | null {
  const skill: SkillDef | undefined = node.unlock === null ? undefined : content.skills.get(node.unlock);
  if (skill === undefined) return null;
  const slot: number = placeLearned(content, bar, skill.id).indexOf(skill.id);
  const tags: string = [categoryName(skill.category), damageWord(skill)].filter((word: string): boolean => word.length > 0).join(' · ');
  return { skill, tags, cost: costWords(skill, hero === undefined ? skill.cooldown : cooldownAtLevel(content, skill, hero)), slot: slot < 0 ? null : slot };
}
