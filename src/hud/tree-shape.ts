import type { Content, SkillDef, SkillMod, SkillModField, SkillTarget, SkillTreeNodeDef, StatId, StatMod } from '../../sim/content/types.ts';
import { inGroup } from '../../sim/stats.ts';
import { LOWER_IS_STRONGER } from '../../sim/tree-stack.ts';

export const PLACE_SHAPES = ['heart', 'drop', 'shield', 'ward', 'star', 'swift', 'edge', 'flame', 'hourglass'] as const;
export type PlaceShape = (typeof PLACE_SHAPES)[number];

export const PLACE_GLOW = {
  pad: 28,
  blur: 7,
  swell: 1.22,
} as const;

export const PLACE_PATHS: Readonly<Record<PlaceShape, string>> = {
  heart: 'M50 92C20 72 4 54 4 33C4 17 16 7 30 7C39 7 46 12 50 19C54 12 61 7 70 7C84 7 96 17 96 33C96 54 80 72 50 92Z',
  drop: 'M50 3C62 22 86 42 86 62C86 83 70 97 50 97C30 97 14 83 14 62C14 42 38 22 50 3Z',
  shield: 'M50 4L86 15Q90 16 90 21C90 55 76 80 52 96Q50 97 48 96C24 80 10 55 10 21Q10 16 14 15Z',
  ward: 'M31 4H69L96 31V69L69 96H31L4 69V31Z',
  star: 'M50.0 2.0 L64.2 15.8 L83.9 16.1 L84.2 35.8 L98.0 50.0 L84.2 64.2 L83.9 83.9 L64.2 84.2 L50.0 98.0 L35.8 84.2 L16.1 83.9 L15.8 64.2 L2.0 50.0 L15.8 35.8 L16.1 16.1 L35.8 15.8Z',
  swift: 'M50 4L94 46V94L50 70L6 94V46Z',
  edge: 'M50 3L91 27V73L50 97L9 73V27Z',
  flame: 'M50 2C58 20 76 30 82 48C85 40 85 33 83 27C93 39 96 53 94 67C90 86 72 98 50 98C28 98 10 86 6 67C4 53 9 41 19 33C19 41 21 47 25 51C29 32 44 22 50 2Z',
  hourglass: 'M8 2H92V13H84L57 50L84 87H92V98H8V87H16L43 50L16 13H8Z',
};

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
  fireResist: 'ward',
  shadowResist: 'ward',
};

const SKILL_SHAPES: Readonly<Record<SkillModField, PlaceShape | null>> = {
  damagePercent: 'edge',
  areaPercent: null,
  rangePercent: null,
  durationPercent: 'hourglass',
  cooldownPercent: 'swift',
  manaCostPercent: 'drop',
  knockbackPercent: null,
  staggerPercent: null,
  projectiles: null,
  fan: null,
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

function svgImage(viewBox: string, body: string): string {
  const svg: string = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='${viewBox}' preserveAspectRatio='none'>${body}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

export function placeMask(shape: PlaceShape): string {
  return svgImage('0 0 100 100', `<path d='${PLACE_PATHS[shape]}'/>`);
}

export function placeGlow(shape: PlaceShape): string {
  const { pad, blur, swell }: typeof PLACE_GLOW = PLACE_GLOW;
  const filter: string = `<filter id='g' x='-50%' y='-50%' width='200%' height='200%'><feGaussianBlur stdDeviation='${blur}'/></filter>`;
  const path: string = `<path d='${PLACE_PATHS[shape]}' filter='url(#g)' transform='translate(50 50) scale(${swell}) translate(-50 -50)'/>`;
  return svgImage(`${-pad} ${-pad} ${100 + pad * 2} ${100 + pad * 2}`, `<defs>${filter}</defs>${path}`);
}
