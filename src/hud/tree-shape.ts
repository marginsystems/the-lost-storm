import type { Content, SkillDef, SkillMod, SkillModField, SkillTarget, SkillTreeNodeDef, StatId, StatMod } from '../../sim/content/types.ts';
import { inGroup } from '../../sim/stats.ts';
import { LOWER_IS_STRONGER } from '../../sim/tree-stack.ts';

export const PLACE_SHAPES = ['heart', 'drop', 'shield', 'ward', 'star', 'swift', 'edge', 'flame'] as const;
export type PlaceShape = (typeof PLACE_SHAPES)[number];

const STAT_SHAPES: Readonly<Record<StatId, PlaceShape | null>> = {
  maxLife: 'heart',
  maxMana: 'drop',
  lifeRegen: 'heart',
  manaRegen: 'drop',
  damageMin: 'edge',
  damageMax: 'edge',
  damagePercent: 'edge',
  attackSpeed: 'swift',
  critChance: 'star',
  critMultiplier: 'star',
  moveSpeed: 'swift',
  armour: 'shield',
  goldFind: null,
  stormResist: 'ward',
  frostResist: 'ward',
};

const SKILL_SHAPES: Readonly<Record<SkillModField, PlaceShape | null>> = {
  damagePercent: 'edge',
  areaPercent: null,
  rangePercent: null,
  durationPercent: null,
  cooldownPercent: 'swift',
  manaCostPercent: 'drop',
  knockbackPercent: null,
  staggerPercent: null,
  projectiles: null,
  pierce: null,
  chains: null,
  chainFalloff: null,
  momentumCapPercent: 'swift',
  momentumGracePercent: 'swift',
  momentumSteadyPercent: 'swift',
  lifePerHit: 'heart',
  lifeOnHit: 'heart',
  leech: 'heart',
  echo: null,
  pull: null,
  spread: null,
  forkLength: null,
};

function targetSkills(content: Content, target: SkillTarget): SkillDef[] {
  if (target.type === 'skill') {
    const skill: SkillDef | undefined = content.skills.get(target.skill);
    return skill === undefined ? [] : [skill];
  }
  return [...content.skills.values()].filter((skill: SkillDef): boolean => inGroup(content, target.group, skill.id));
}

export function elementalTarget(content: Content, target: SkillTarget): boolean {
  const skills: readonly SkillDef[] = targetSkills(content, target);
  const elemental: number = skills.filter((skill: SkillDef): boolean => skill.element !== 'physical').length;
  return skills.length > 0 && elemental * 2 > skills.length;
}

function statShape(mod: StatMod): PlaceShape | null {
  return mod.value > 0 ? STAT_SHAPES[mod.stat] : null;
}

function skillShape(content: Content, mod: SkillMod): PlaceShape | null {
  const helps: boolean = LOWER_IS_STRONGER.has(mod.field) ? mod.value < 0 : mod.value > 0;
  if (!helps) return null;
  if (mod.field === 'damagePercent' && elementalTarget(content, mod.target)) return 'flame';
  return SKILL_SHAPES[mod.field];
}

export function placeShape(content: Content, node: SkillTreeNodeDef): PlaceShape | null {
  if (node.unlock !== null || node.kind === 'keystone' || node.variants.length > 0) return null;
  for (const mod of node.statMods) {
    const shape: PlaceShape | null = statShape(mod);
    if (shape !== null) return shape;
  }
  for (const mod of node.skillMods) {
    const shape: PlaceShape | null = skillShape(content, mod);
    if (shape !== null) return shape;
  }
  return null;
}
