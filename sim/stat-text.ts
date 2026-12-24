import { key, t } from './text/translate.ts';
import type { ChartGroup, Content, EmpoweredMod, ModOp, SkillMod, SkillModField, SkillTarget, StatId, StatMod } from './content/types.ts';

const RATIO_STATS: ReadonlySet<StatId> = new Set<StatId>(['damagePercent', 'attackSpeed', 'critChance', 'critMultiplier', 'goldFind', 'stormResist', 'frostResist', 'fireResist', 'shadowResist']);
const DECIMAL_STATS: ReadonlySet<StatId> = new Set<StatId>(['lifeRegen', 'manaRegen']);

const STAT_LABELS: Readonly<Record<StatId, string>> = {
  maxLife: key('Maximum Life'),
  maxMana: key('Maximum Mana'),
  lifeRegen: key('Life Regenerated per Second'),
  manaRegen: key('Mana Regenerated per Second'),
  damageMin: key('Minimum Damage'),
  damageMax: key('Maximum Damage'),
  damagePercent: key('Damage'),
  attackSpeed: key('Attack Speed'),
  critChance: key('Critical Strike Chance'),
  critMultiplier: key('Critical Strike Damage'),
  moveSpeed: key('Movement Speed'),
  armour: key('Armour'),
  goldFind: key('Gold Found'),
  stormResist: key('Storm Resistance'),
  frostResist: key('Frost Resistance'),
  fireResist: key('Fire Resistance'),
  shadowResist: key('Shadow Resistance'),
};

export function statLabel(stat: StatId): string {
  return t(STAT_LABELS[stat]);
}

export function isRatio(stat: StatId, op: ModOp): boolean {
  return op === 'percent' || RATIO_STATS.has(stat);
}

export function roundStat(stat: StatId, op: ModOp, value: number): number {
  if (isRatio(stat, op)) return Math.round(value * 100) / 100;
  if (DECIMAL_STATS.has(stat)) return Math.round(value * 10) / 10;
  return Math.round(value);
}

export function describeMod(mod: StatMod): string {
  const sign: string = mod.value < 0 ? '−' : '+';
  const size: number = Math.abs(mod.value);
  if (isRatio(mod.stat, mod.op)) return t('{sign}{amount}% {stat}', { sign, amount: Math.round(size * 100), stat: statLabel(mod.stat) });
  return t('{sign}{amount} {stat}', { sign, amount: size, stat: statLabel(mod.stat) });
}

export function describeExactMod(mod: StatMod): string {
  if (!isRatio(mod.stat, mod.op)) return describeMod(mod);
  const sign: string = mod.value < 0 ? '−' : '+';
  return t('{sign}{amount}% {stat}', { sign, amount: Number((Math.abs(mod.value) * 100).toFixed(1)), stat: statLabel(mod.stat) });
}

function targetName(content: Content, target: SkillTarget): string {
  if (target.type === 'skill') return content.skills.get(target.skill)?.name ?? target.skill;
  return content.chart.groups.find((group: ChartGroup): boolean => group.id === target.group)?.name ?? target.group;
}

interface FieldWords {
  readonly word: string;
  readonly count: boolean;
}

const FIELD_WORDS: Readonly<Record<SkillModField, FieldWords>> = {
  damagePercent: { word: key('damage'), count: false },
  areaPercent: { word: key('area'), count: false },
  rangePercent: { word: key('range'), count: false },
  durationPercent: { word: key('duration'), count: false },
  cooldownPercent: { word: key('cooldown'), count: false },
  manaCostPercent: { word: key('mana cost'), count: false },
  knockbackPercent: { word: key('knockback'), count: false },
  staggerPercent: { word: key('stagger'), count: false },
  projectiles: { word: key('projectiles'), count: true },
  fan: { word: key('fanned bolts'), count: true },
  pierce: { word: key('pierce'), count: true },
  chains: { word: key('chains'), count: true },
  chainFalloff: { word: key('chain falloff'), count: false },
  momentumCapPercent: { word: key('momentum cap'), count: false },
  momentumGracePercent: { word: key('momentum grace'), count: false },
  momentumSteadyPercent: { word: key('momentum to stand steady'), count: false },
  lifePerHit: { word: key('life per hit'), count: true },
  lifeOnHit: { word: key('life on hit'), count: true },
  leech: { word: key('life leech'), count: false },
  echo: { word: key('echo'), count: false },
  pull: { word: key('pull'), count: true },
  spread: { word: key('degrees of spread'), count: true },
  forkLength: { word: key('metres of forked seam'), count: true },
};

export function describeEmpoweredMod(mod: EmpoweredMod): string {
  const sign: string = mod.value < 0 ? '-' : '+';
  const size: number = Math.abs(mod.value);
  const words: FieldWords = FIELD_WORDS[mod.field];
  if (words.count) return t('{sign}{amount} {field}', { sign, amount: size, field: t(words.word) });
  return t('{sign}{amount}% {field}', { sign, amount: Math.round(size * 100), field: t(words.word) });
}

export function describeSkillMod(content: Content, mod: SkillMod): string {
  return t('{mod} ({target})', { mod: describeEmpoweredMod(mod), target: targetName(content, mod.target) });
}
