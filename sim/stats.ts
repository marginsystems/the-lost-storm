import type { FollowUp } from './content/minion-types.ts';
import type { PressDef } from './content/shape-types.ts';
import type { ArmourScale, Content, DamageType, Delivery, EmpoweredMod, PowerDef, ProjectileDelivery, ResistanceRules, ResistedType, SkillCap, SkillTarget, SkillDef, SkillMod, SkillModField, SkillTreeNodeDef, SkillVariant, StatBlock, StatId, StatMod } from './content/types.ts';
import { ITEM_SLOTS, STAT_IDS } from './content/types.ts';
import { itemMods } from './items.ts';
import type { Equipment } from './world/types.ts';
import { masteredPlace, masteryCount } from './mastery.ts';
import { ANY_WEAPON, empoweredBy, empoweredMods, heldGroup, heldPlace } from './weapons.ts';
import { widerWave } from './widen.ts';

export const MIN_ATTACK_SPEED: number = 0.2;
const MIN_CYCLE: number = 0.05;
export const ADDED_ECHO = { delay: 0.35, heldDamage: 0.5 } as const;

export interface StatPrefix {
  readonly flat: StatBlock;
  readonly percent: Partial<Record<StatId, number>>;
}

interface ContentIndex {
  readonly nodeById: ReadonlyMap<string, SkillTreeNodeDef>;
  readonly nodeOrder: ReadonlyMap<string, number>;
  readonly groupSkills: ReadonlyMap<string, ReadonlySet<string>>;
}

const CONTENT_INDEX: WeakMap<Content, ContentIndex> = new WeakMap<Content, ContentIndex>();

function contentIndex(content: Content): ContentIndex {
  const cached: ContentIndex | undefined = CONTENT_INDEX.get(content);
  if (cached !== undefined) return cached;
  const nodeById: Map<string, SkillTreeNodeDef> = new Map<string, SkillTreeNodeDef>();
  const nodeOrder: Map<string, number> = new Map<string, number>();
  content.skillTree.forEach((node: SkillTreeNodeDef, index: number): void => {
    nodeById.set(node.id, node);
    nodeOrder.set(node.id, index);
  });
  const groupSkills: Map<string, ReadonlySet<string>> = new Map<string, ReadonlySet<string>>();
  for (const entry of content.chart.groups) {
    const existing: ReadonlySet<string> | undefined = groupSkills.get(entry.id);
    if (existing === undefined) {
      groupSkills.set(entry.id, new Set<string>(entry.skills));
    } else {
      const merged: Set<string> = new Set<string>(existing);
      for (const skill of entry.skills) merged.add(skill);
      groupSkills.set(entry.id, merged);
    }
  }
  const built: ContentIndex = { nodeById, nodeOrder, groupSkills };
  CONTENT_INDEX.set(content, built);
  return built;
}

export function foldStatMods(base: StatBlock, mods: readonly StatMod[]): StatPrefix {
  const flat: StatBlock = { ...base };
  const percent: Partial<Record<StatId, number>> = {};
  for (const mod of mods) {
    if (mod.op === 'add') flat[mod.stat] += mod.value;
    else percent[mod.stat] = (percent[mod.stat] ?? 0) + mod.value;
  }
  return { flat, percent };
}

export function applyMods(base: StatBlock, mods: readonly StatMod[]): StatBlock {
  const { flat, percent } = foldStatMods(base, mods);
  for (const stat of STAT_IDS) flat[stat] *= 1 + (percent[stat] ?? 0);
  return flat;
}

export function staticStatPrefix(content: Content, level: number, equipped: Equipment, placed: readonly SkillTreeNodeDef[]): StatPrefix {
  const mods: StatMod[] = [];
  for (const mod of content.player.perLevel) mods.push({ ...mod, value: mod.value * (level - 1) });
  for (const slot of ITEM_SLOTS) {
    const item = equipped[slot];
    if (item !== null) mods.push(...itemMods(content, item));
  }
  for (const node of placed) mods.push(...node.statMods);
  return foldStatMods(content.player.baseStats, mods);
}

export function finishStats(content: Content, prefix: StatPrefix, extra: readonly StatMod[]): StatBlock {
  const flat: StatBlock = { ...prefix.flat };
  const percent: Partial<Record<StatId, number>> = { ...prefix.percent };
  for (const mod of extra) {
    if (mod.op === 'add') flat[mod.stat] += mod.value;
    else percent[mod.stat] = (percent[mod.stat] ?? 0) + mod.value;
  }
  for (const stat of STAT_IDS) flat[stat] *= 1 + (percent[stat] ?? 0);
  flat.damageMax = Math.max(flat.damageMax, flat.damageMin);
  for (const cap of content.player.caps) flat[cap.stat] = Math.min(flat[cap.stat], cap.max);
  return flat;
}

export function allocatedNodes(content: Content, allocated: readonly string[], held: string | null): SkillTreeNodeDef[] {
  const { nodeById, nodeOrder } = contentIndex(content);
  const seen: Set<string> = new Set<string>();
  const picked: { readonly order: number; readonly node: SkillTreeNodeDef }[] = [];
  for (const id of allocated) {
    if (seen.has(id)) continue;
    seen.add(id);
    const node: SkillTreeNodeDef | undefined = nodeById.get(id);
    const order: number | undefined = nodeOrder.get(id);
    if (node !== undefined && order !== undefined) picked.push({ order, node });
  }
  const ordered: readonly { readonly order: number; readonly node: SkillTreeNodeDef }[] = picked.length > 1 ? picked.toSorted((a, b): number => a.order - b.order) : picked;
  return ordered.map(({ node }): SkillTreeNodeDef => heldPlace(masteredPlace(node, masteryCount(content, node, allocated)), held));
}

export function inAllocationOrder(placed: readonly SkillTreeNodeDef[], allocated: readonly string[]): SkillTreeNodeDef[] {
  const rank: Map<string, number> = new Map<string, number>();
  allocated.forEach((id: string, index: number): void => {
    if (!rank.has(id)) rank.set(id, index);
  });
  return placed.toSorted((a: SkillTreeNodeDef, b: SkillTreeNodeDef): number => (rank.get(a.id) ?? -1) - (rank.get(b.id) ?? -1));
}

export function computeStats(content: Content, level: number, equipped: Equipment, allocated: readonly string[], extra: readonly StatMod[] = [], held: string | null = heldGroup(content, equipped)): StatBlock {
  const stats: StatBlock = uncappedStats(content, level, equipped, allocated, extra, held);
  for (const cap of content.player.caps) stats[cap.stat] = Math.min(stats[cap.stat], cap.max);
  return stats;
}

export function uncappedStats(content: Content, level: number, equipped: Equipment, allocated: readonly string[], extra: readonly StatMod[] = [], held: string | null = heldGroup(content, equipped)): StatBlock {
  const mods: StatMod[] = [];
  for (const mod of content.player.perLevel) mods.push({ ...mod, value: mod.value * (level - 1) });
  for (const slot of ITEM_SLOTS) {
    const item = equipped[slot];
    if (item !== null) mods.push(...itemMods(content, item));
  }
  for (const node of allocatedNodes(content, allocated, held)) mods.push(...node.statMods);
  mods.push(...extra);
  const stats: StatBlock = applyMods(content.player.baseStats, mods);
  stats.damageMax = Math.max(stats.damageMax, stats.damageMin);
  return stats;
}

function sumSkillMod(mods: readonly SkillMod[], field: SkillMod['field']): number {
  return mods.filter((mod: SkillMod): boolean => mod.field === field).reduce((sum: number, mod: SkillMod): number => sum + mod.value, 0);
}

interface DeliveryScale {
  readonly area: number;
  readonly range: number;
  readonly duration: number;
  readonly projectiles: number;
  readonly fan: number;
  readonly pierce: number;
  readonly chains: number;
  readonly falloff: number;
  readonly spread: number;
  readonly forkLength: number;
}

function volleyOf(delivery: ProjectileDelivery, scale: DeliveryScale): Pick<ProjectileDelivery, 'count' | 'fan'> {
  const count: number = delivery.count + scale.projectiles;
  const fan: number = (delivery.fan ?? 0) + scale.fan;
  if (fan === 0) return { count };
  return delivery.oncePerVolley === true ? { count: count + fan } : { count, fan };
}

function scaledDelivery(delivery: Delivery, scale: DeliveryScale): Delivery {
  const { area, range, duration } = scale;
  let scaled: Delivery;
  switch (delivery.type) {
    case 'arc':
      scaled = { ...delivery, reach: delivery.reach * area };
      break;
    case 'nova':
      scaled = { ...delivery, radius: delivery.radius * area };
      break;
    case 'mark':
      scaled = { ...delivery, radius: delivery.radius * area, range: delivery.range * range };
      break;
    case 'projectile':
      scaled = { ...delivery, radius: delivery.radius * area, range: delivery.range * range, ...volleyOf(delivery, scale), pierce: delivery.pierce + scale.pierce, spreadDegrees: Math.max(0, delivery.spreadDegrees + scale.spread) };
      break;
    case 'dash':
      scaled = { ...delivery, distance: delivery.distance * range };
      break;
    case 'revive':
      scaled = { ...delivery, range: delivery.range * range };
      break;
    case 'field':
      scaled = { ...delivery, radius: delivery.radius * area, range: delivery.range * range, duration: delivery.duration * duration };
      break;
    case 'chain':
      scaled = { ...delivery, jumpRange: delivery.jumpRange * area, range: delivery.range * range, jumps: Math.max(0, delivery.jumps + scale.chains), falloff: Math.max(0, delivery.falloff + scale.falloff) };
      break;
    case 'area':
      scaled = {
        ...delivery,
        radius: delivery.radius * area,
        length: delivery.length * area,
        range: delivery.range * range,
        duration: delivery.duration * duration,
        ...(delivery.fork === undefined ? {} : { fork: { ...delivery.fork, length: Math.max(0, delivery.fork.length + scale.forkLength) } }),
      };
      break;
    case 'blink':
      scaled = { ...delivery, radius: delivery.radius * area, range: delivery.range * range };
      break;
    case 'beam':
      scaled = { ...delivery, width: delivery.width * area, range: delivery.range * range };
      break;
    case 'summon':
      scaled = { ...delivery, count: delivery.companyHome === undefined ? delivery.count + scale.projectiles : delivery.count, limit: delivery.limit + scale.projectiles, lifetime: delivery.lifetime * duration, spread: delivery.spread * area };
      break;
  }
  return scaled;
}

export function inGroup(content: Content, group: string, skill: string): boolean {
  return contentIndex(content).groupSkills.get(group)?.has(skill) ?? false;
}

export function skillMatches(content: Content, target: SkillTarget | null, skill: SkillDef): boolean {
  if (target === null) return true;
  return target.type === 'skill' ? target.skill === skill.id || target.skill === skill.form
    : inGroup(content, target.group, skill.id) || inGroup(content, target.group, skill.form);
}

export function modTargets(content: Content, mod: SkillMod, through: readonly string[]): boolean {
  const target: SkillTarget = mod.target;
  return target.type === 'skill' ? through.includes(target.skill) : through.some((skill: string): boolean => inGroup(content, target.group, skill));
}

export interface ChosenSkill {
  readonly skill: SkillDef;
  readonly through: readonly string[];
}

function varied(content: Content, chosen: ChosenSkill, variants: readonly SkillVariant[]): ChosenSkill {
  const current: string = chosen.through[chosen.through.length - 1] ?? chosen.skill.id;
  for (const entry of variants) {
    if (entry.skill !== current) continue;
    const variant: SkillDef | undefined = content.skills.get(entry.becomes);
    if (variant !== undefined) return { skill: { ...variant, id: chosen.skill.id }, through: [...chosen.through, entry.becomes] };
  }
  return chosen;
}

function chained(content: Content, chosen: ChosenSkill, variants: readonly SkillVariant[]): ChosenSkill {
  let current: ChosenSkill = chosen;
  for (let step: number = 0; step < variants.length; step += 1) {
    const next: ChosenSkill = varied(content, current, variants);
    const reached: string | undefined = next.through[next.through.length - 1];
    if (next === current || reached === undefined || current.through.includes(reached)) return current;
    current = next;
  }
  return current;
}

export type ChangeChoice = Readonly<Record<string, string>>;

export function activeChanges(variants: readonly SkillVariant[], chosen: ChangeChoice): SkillVariant[] {
  return variants.filter((entry: SkillVariant): boolean => {
    const rivals: readonly SkillVariant[] = variants.filter((other: SkillVariant): boolean => other.skill === entry.skill);
    const kept: SkillVariant | undefined = rivals.find((other: SkillVariant): boolean => other.becomes === chosen[entry.skill]) ?? rivals[0];
    return kept === entry;
  });
}

function chainFromOrdered(content: Content, skill: SkillDef, taken: readonly SkillTreeNodeDef[], powers: readonly PowerDef[], worn: readonly SkillVariant[], chosen: ChangeChoice): ChosenSkill {
  const fromTree: readonly SkillVariant[] = activeChanges(taken.flatMap((node: SkillTreeNodeDef): readonly SkillVariant[] => node.variants), chosen);
  const fromPowers: readonly SkillVariant[] = powers.flatMap((power: PowerDef): readonly SkillVariant[] => power.variants);
  return chained(content, varied(content, { skill, through: [skill.id] }, worn), [...fromPowers, ...fromTree]);
}

function chainFrom(content: Content, skill: SkillDef, placed: readonly SkillTreeNodeDef[], allocated: readonly string[], powers: readonly PowerDef[], worn: readonly SkillVariant[], chosen: ChangeChoice): ChosenSkill {
  return chainFromOrdered(content, skill, inAllocationOrder(placed, allocated), powers, worn, chosen);
}

export function variantChain(content: Content, skill: SkillDef, allocated: readonly string[], powers: readonly PowerDef[] = [], worn: readonly SkillVariant[] = [], held: string | null = ANY_WEAPON, chosen: ChangeChoice = {}): ChosenSkill {
  return chainFrom(content, skill, allocatedNodes(content, allocated, held), allocated, powers, worn, chosen);
}

export function chosenVariant(content: Content, skill: SkillDef, allocated: readonly string[], powers: readonly PowerDef[] = [], worn: readonly SkillVariant[] = [], held: string | null = ANY_WEAPON, chosen: ChangeChoice = {}): SkillDef {
  return variantChain(content, skill, allocated, powers, worn, held, chosen).skill;
}

interface SkillEcho {
  readonly echo: number;
  readonly echoShare: number;
}

function echoOf(skill: SkillDef, share: number): SkillEcho {
  const kept: SkillEcho = { echo: skill.echo, echoShare: skill.echoShare };
  if (skill.echo > 0 || share <= 0 || skill.momentum !== null) return kept;
  if (skill.delivery.type === 'dash' || skill.delivery.type === 'revive') return kept;
  return { echo: ADDED_ECHO.delay, echoShare: Math.min(1, share) };
}

function heldEchoScale(skill: SkillDef, share: number): number {
  if (skill.momentum === null || skill.echo > 0 || share <= 0) return 1;
  return 1 + Math.min(1, share) * ADDED_ECHO.heldDamage;
}

export function cappedSkillMod(caps: readonly SkillCap[], field: SkillModField, total: number): number {
  let held: number = total;
  for (const cap of caps) {
    if (cap.field !== field) continue;
    if (cap.min !== null) held = Math.max(held, cap.min);
    if (cap.max !== null) held = Math.min(held, cap.max);
  }
  return held;
}

type FieldTotal = (field: SkillModField) => number;

function scaleOf(total: number): number {
  return Math.max(0, 1 + total);
}

function pulled(skill: SkillDef, sum: FieldTotal): number {
  const pull: number = sum('pull');
  return pull > 0 ? -pull : skill.knockback * (1 + sum('knockbackPercent'));
}

export interface SkillProgress {
  readonly level: number;
  readonly allocated: readonly string[];
}

export function cooldownAtLevel(content: Content, skill: SkillDef, hero: SkillProgress, modifier: number = 0): number {
  const rule = content.player.levelCooldown;
  const grows: boolean = hero.level > 1 && rule.skills.includes(skill.form) && rule.requiresAny.some((id: string): boolean => hero.allocated.includes(id));
  const recovery: number = grows ? 1 + rule.recoveryPerLevel * (hero.level - 1) : 1;
  const reduction: number = cappedSkillMod(content.player.skillCaps, 'cooldownPercent', (1 + modifier) / recovery - 1);
  return skill.cooldown * scaleOf(reduction);
}

export function preStatsSkill(content: Content, base: SkillDef, placed: readonly SkillTreeNodeDef[], ordered: readonly SkillTreeNodeDef[], allocated: readonly string[], powers: readonly PowerDef[], worn: readonly SkillVariant[], held: string | null, chosen: ChangeChoice, level: number): SkillDef {
  return modded(content, chainFromOrdered(content, base, ordered, powers, worn, chosen), base, placed, powers, held, { allocated, level });
}

export function applySkillStats(content: Content, skill: SkillDef, placed: readonly SkillTreeNodeDef[], allocated: readonly string[], powers: readonly PowerDef[], held: string | null, level: number, stats: StatBlock | undefined, resolveCast: (spell: SkillDef) => SkillDef): SkillDef {
  if (stats === undefined) return skill;
  const { dpsSupport, dpsFalloff, shortfall: rule } = skill.damage;
  if (rule === undefined && dpsSupport === undefined && dpsFalloff === undefined) return skill;
  const coverage = (start: number, count: number): number => Math.min(
    1,
    allocated.length / (start * content.chart.pointsPerLevel),
    powers.filter((power: PowerDef): boolean => power.family !== '').length / count,
  );
  const castScale: number = skill.followUps.reduce((total: number, follow: FollowUp): number => total + follow.share, 1) + (skill.echo > 0 ? skill.echoShare : 0);
  const cycle: number = skill.press?.type === 'channel'
    ? skill.press.interval / (skill.scalesWithAttackSpeed ? effectiveAttackSpeed(stats) : 1)
    : Math.max(skill.windup + skill.recovery, skill.cooldown, MIN_CYCLE);
  const damage = skill.damage;
  let bonus: number = 0;
  if (dpsSupport !== undefined && held !== null && level > dpsSupport.startLevel) {
    const rate: number = Math.min(dpsSupport.limit, (level - dpsSupport.startLevel) * dpsSupport.perLevel);
    const target: number = rate * cycle / (castScale * Math.max(1, critFactor(stats)));
    bonus = Math.max(0, target - normalHit(stats, skill)) * dpsSupport.share * coverage(dpsSupport.startLevel, dpsSupport.fullAtPowers);
  }
  if (rule !== undefined && level > rule.startLevel) {
    const share: number = rule.fullAtPowers === undefined ? 1 : coverage(rule.startLevel, rule.fullAtPowers);
    bonus = Math.max(bonus, shortfallBonus(skill, stats, level, castScale, rule) * share);
  }
  const lifted: SkillDef = bonus === 0 ? skill : { ...skill, damage: { ...damage, flatMin: damage.flatMin + bonus, flatMax: damage.flatMax + bonus } };
  if (dpsFalloff === undefined) return lifted;
  const rate: number = expectedHit(stats, lifted) * castScale / cycle;
  const threshold: number = falloffThreshold(dpsFalloff, level);
  const direct: number = falloffScale(rate, threshold, dpsFalloff.retained);
  const reduced: SkillDef = direct === 1 ? lifted : scaleHit(lifted, direct);
  const combined = dpsFalloff.withHitCasts;
  if (combined === undefined) return reduced;
  const period: number = skill.echo > 0 ? cycle / 2 : cycle;
  let casts: number = 0;
  for (const source of [...placed, ...powers]) {
    for (const trigger of source.triggers) {
      const effect = trigger.effect;
      if (trigger.on !== 'hit' || trigger.target !== 'any' || effect.type !== 'cast' || !skillMatches(content, trigger.skill, skill)) continue;
      const spell = content.skills.get(effect.skill);
      if (spell === undefined) continue;
      const cast = resolveCast(spell);
      casts += expectedHit(stats, sharedDamage(cast, effect.weaponShare)) / Math.max(trigger.cooldown, period * trigger.every);
    }
  }
  if (casts === 0) return reduced;
  const budget: number = combined.threshold * Math.max(1, level / dpsFalloff.baseLevel) ** combined.exponent;
  const scale: number = falloffScale(rate * direct + casts, budget, dpsFalloff.retained);
  if (scale === 1) return reduced;
  const scaled: SkillDef = scaleHit(reduced, scale);
  return { ...scaled, damage: { ...scaled.damage, hitTriggerScale: scale } };
}

export function resolveSkill(content: Content, base: SkillDef, allocated: readonly string[], powers: readonly PowerDef[] = [], worn: readonly SkillVariant[] = [], held: string | null = ANY_WEAPON, chosen: ChangeChoice = {}, level: number = 1, stats?: StatBlock): SkillDef {
  const placed: readonly SkillTreeNodeDef[] = allocatedNodes(content, allocated, held);
  const ordered: readonly SkillTreeNodeDef[] = inAllocationOrder(placed, allocated);
  const skill = preStatsSkill(content, base, placed, ordered, allocated, powers, worn, held, chosen, level);
  return applySkillStats(content, skill, placed, allocated, powers, held, level, stats, (spell: SkillDef): SkillDef => preStatsSkill(content, spell, placed, ordered, allocated, powers, worn, held, chosen, level));
}

function falloffScale(rate: number, threshold: number, retained: number): number {
  return rate <= threshold ? 1 : (threshold + (rate - threshold) * retained) / rate;
}

export function sharedDamage(skill: SkillDef, share: number | undefined): SkillDef {
  return share === undefined ? skill : { ...skill, damage: { ...skill.damage, weaponPercent: skill.damage.weaponPercent * share } };
}

export function scaleHit(skill: SkillDef, scale: number): SkillDef {
  const damage = skill.damage;
  return { ...skill, damage: {
    ...damage,
    weaponPercent: damage.weaponPercent * scale,
    flatMin: damage.flatMin * scale,
    flatMax: damage.flatMax * scale,
  } };
}

export function channelCast(skill: SkillDef, source: SkillDef, stats: StatBlock, every: number, cooldown: number): SkillDef {
  if (source.momentum === null || source.press?.type !== 'channel' || skill.cooldown <= 0) return skill;
  const interval: number = source.press.interval / (source.scalesWithAttackSpeed ? effectiveAttackSpeed(stats) : 1);
  const period: number = Math.max(cooldown, every * interval);
  return period >= skill.cooldown ? skill : scaleHit(skill, period / skill.cooldown);
}

function falloffThreshold(rule: NonNullable<SkillDef['damage']['dpsFalloff']>, level: number): number {
  if (level >= rule.baseLevel) return rule.threshold * (level / rule.baseLevel) ** rule.exponent;
  if (rule.early === undefined) return rule.threshold;
  const progress: number = Math.max(0, level - rule.early.level) / (rule.baseLevel - rule.early.level);
  return rule.early.threshold + progress * (rule.threshold - rule.early.threshold);
}

function shortfallBonus(skill: SkillDef, stats: StatBlock, level: number, castScale: number, rule: NonNullable<SkillDef['damage']['shortfall']>): number {
  const perCast: number = Math.min(rule.limit, (level - rule.startLevel) * rule.perLevel);
  const channel = rule.channelDps;
  const rate: number = channel === undefined ? 0 : Math.min(channel.limit, Math.max(0, level - channel.startLevel) * channel.perLevel);
  const speed: number = skill.scalesWithAttackSpeed ? effectiveAttackSpeed(stats) : 1;
  const perTurn: number = skill.press?.type === 'channel' ? rate * skill.press.interval / (speed * Math.max(1, critFactor(stats))) : 0;
  const target: number = Math.max(perCast, perTurn) / castScale;
  return Math.max(0, target - normalHit(stats, skill)) * rule.share;
}

export function resolveLeft(content: Content, parent: SkillDef, left: SkillDef, allocated: readonly string[], powers: readonly PowerDef[] = [], held: string | null = ANY_WEAPON, level: number = 1): SkillDef {
  return modded(content, { skill: left, through: [parent.id, left.id] }, left, allocatedNodes(content, allocated, held), powers, held, { allocated, level });
}

function scaledPress(press: PressDef | null, duration: number): PressDef | null {
  return press !== null && press.type === 'travel' ? { ...press, max: press.max * duration } : press;
}

function modded(content: Content, { skill, through }: ChosenSkill, base: SkillDef, placed: readonly SkillTreeNodeDef[], powers: readonly PowerDef[], held: string | null, hero: SkillProgress): SkillDef {
  const empowered: readonly SkillMod[] = empoweredMods(empoweredBy(skill, base), held).map((mod: EmpoweredMod): SkillMod => ({ target: { type: 'skill', skill: skill.id }, field: mod.field, value: mod.value }));
  const mods: SkillMod[] = [...placed.flatMap((node: SkillTreeNodeDef): readonly SkillMod[] => node.skillMods), ...powers.flatMap((power: PowerDef): readonly SkillMod[] => power.skillMods)].filter((mod: SkillMod): boolean => modTargets(content, mod, through));
  mods.push(...empowered);
  const cooldown: number = cooldownAtLevel(content, skill, hero, sumSkillMod(mods, 'cooldownPercent'));
  const ramp: number = Math.min(1, hero.level / (skill.damage.fullGrowthLevel ?? 1));
  const growth: number = (skill.damage.flatPerLevel ?? 0) * Math.max(0, hero.level - 1) * ramp;
  if (mods.length === 0 && growth === 0) return cooldown === skill.cooldown ? skill : { ...skill, cooldown };
  const sum: FieldTotal = (field: SkillModField): number => cappedSkillMod(content.player.skillCaps, field, sumSkillMod(mods, field));
  const area: number = scaleOf(sum('areaPercent'));
  const duration: number = scaleOf(sum('durationPercent'));
  const delivery: Delivery = scaledDelivery(skill.delivery, {
    area,
    range: scaleOf(sum('rangePercent')),
    duration,
    projectiles: sum('projectiles'),
    fan: sum('fan'),
    pierce: sum('pierce'),
    chains: sum('chains'),
    falloff: sum('chainFalloff'),
    spread: sum('spread'),
    forkLength: sum('forkLength'),
  });
  const manaCost: number = Math.round(skill.manaCost * scaleOf(sum('manaCostPercent')));
  const refund: number = skill.momentum?.timedRegenLimit !== undefined && manaCost < skill.manaCost ? manaCost / skill.manaCost : 1;
  const damageScale: number = scaleOf(sum('damagePercent')) * heldEchoScale(skill, sum('echo'));
  return {
    ...skill,
    delivery,
    press: scaledPress(skill.press, duration),
    vfx: widerWave(skill.vfx, area),
    damage: {
      ...(skill.damage.shortfall === undefined ? {} : { shortfall: skill.damage.shortfall }),
      ...(skill.damage.dpsSupport === undefined ? {} : { dpsSupport: skill.damage.dpsSupport }),
      ...(skill.damage.dpsFalloff === undefined ? {} : { dpsFalloff: skill.damage.dpsFalloff }),
      type: skill.damage.type,
      weaponPercent: skill.damage.weaponPercent * damageScale,
      flatMin: (skill.damage.flatMin + growth) * damageScale,
      flatMax: (skill.damage.flatMax + growth) * damageScale,
    },
    cooldown,
    manaCost,
    knockback: pulled(skill, sum),
    stagger: skill.stagger * scaleOf(sum('staggerPercent')),
    lifeOnHit: skill.lifeOnHit + sum('lifeOnHit'),
    leech: skill.leech + sum('leech'),
    ...echoOf(skill, sum('echo')),
    momentum: skill.momentum === null ? null : {
      ...skill.momentum,
      manaPerHit: skill.momentum.manaPerHit * refund,
      ...(skill.momentum.manaOnKill === undefined ? {} : { manaOnKill: skill.momentum.manaOnKill * refund }),
      cap: Math.max(skill.momentum.perHit, skill.momentum.cap * scaleOf(sum('momentumCapPercent'))),
      grace: skill.momentum.grace * scaleOf(sum('momentumGracePercent')),
      steady: skill.momentum.steady * scaleOf(sum('momentumSteadyPercent')),
      lifePerHit: skill.momentum.lifePerHit + sum('lifePerHit'),
    },
  };
}

export function resolveSkillBar(content: Content, bar: readonly (string | null)[], allocated: readonly string[], powers: readonly PowerDef[] = [], worn: readonly SkillVariant[] = [], held: string | null = ANY_WEAPON, chosen: ChangeChoice = {}, level: number = 1, stats?: StatBlock): (SkillDef | null)[] {
  const placed: readonly SkillTreeNodeDef[] = allocatedNodes(content, allocated, held);
  const ordered: readonly SkillTreeNodeDef[] = inAllocationOrder(placed, allocated);
  const preCache: Map<string, SkillDef> = new Map<string, SkillDef>();
  const resolvePre = (spell: SkillDef): SkillDef => {
    const known: SkillDef | undefined = preCache.get(spell.id);
    if (known !== undefined) return known;
    const made: SkillDef = preStatsSkill(content, spell, placed, ordered, allocated, powers, worn, held, chosen, level);
    preCache.set(spell.id, made);
    return made;
  };
  return bar.map((id: string | null): SkillDef | null => {
    const skill: SkillDef | undefined = id === null ? undefined : content.skills.get(id);
    if (skill === undefined) return null;
    return applySkillStats(content, resolvePre(skill), placed, allocated, powers, held, level, stats, resolvePre);
  });
}

export function armourScaleAt(rules: ResistanceRules, level: number): number {
  const scale: ArmourScale = rules.armourScale;
  return scale.at + scale.perLevel * Math.max(0, level - scale.from);
}

export function armourReduction(armour: number, rules: ResistanceRules, level: number): number {
  const share: number = Math.max(0, armour) / armourScaleAt(rules, level);
  const plain: number = share / (1 + share);
  if (plain <= rules.armourKnee) return plain;
  const knee: number = rules.armourKnee / (1 - rules.armourKnee);
  const room: number = rules.armourCap - rules.armourKnee;
  const slope: number = (1 - rules.armourKnee) ** 2;
  return rules.armourCap - room / (1 + (slope * (share - knee)) / room);
}

export function resistanceOf(stats: StatBlock, type: ResistedType, rules: ResistanceRules, stormTier: number): number {
  const raw: number = stats[`${type}Resist`];
  return Math.min(rules.cap, Math.max(rules.floor, raw - rules.tierPenalty * stormTier));
}

export function damageTakenScale(stats: StatBlock, type: DamageType, rules: ResistanceRules, stormTier: number, level: number): number {
  const armour: number = 1 - armourReduction(stats.armour, rules, level);
  switch (type) {
    case 'physical':
      return armour;
    case 'storm':
    case 'frost':
    case 'fire':
    case 'shadow':
      return armour * (1 - resistanceOf(stats, type, rules, stormTier));
  }
  return armour;
}

export function effectiveAttackSpeed(stats: StatBlock): number {
  return Math.max(MIN_ATTACK_SPEED, stats.attackSpeed);
}

export function skillCycle(stats: StatBlock, skill: SkillDef): number {
  const speed: number = skill.scalesWithAttackSpeed ? effectiveAttackSpeed(stats) : 1;
  return Math.max((skill.windup + skill.recovery) / speed, skill.cooldown, MIN_CYCLE);
}

function normalHit(stats: StatBlock, skill: SkillDef): number {
  const weapon: number = ((stats.damageMin + stats.damageMax) / 2) * (1 + stats.damagePercent) * skill.damage.weaponPercent;
  const flat: number = (skill.damage.flatMin + skill.damage.flatMax) / 2;
  return weapon + flat;
}

function critFactor(stats: StatBlock): number {
  return 1 + Math.min(1, stats.critChance) * (stats.critMultiplier - 1);
}

export function expectedHit(stats: StatBlock, skill: SkillDef): number {
  return normalHit(stats, skill) * critFactor(stats);
}

export function damagePerSecond(stats: StatBlock, skill: SkillDef): number {
  return expectedHit(stats, skill) / skillCycle(stats, skill);
}
