import { STAT_IDS, type ChartGroup, type Content, type PowerDef, type SkillDef, type SkillMod, type SkillTreeNodeDef, type SkillVariant, type StatBlock } from '../../sim/content/types.ts';
import { masteredPlace, masteryCount } from '../../sim/mastery.ts';
import { heldPowers, wornVariants } from '../../sim/powers.ts';
import { isRatio, statLabel } from '../../sim/stat-text.ts';
import { expectedHit, modTargets, resolveLeft, resolveSkill, variantChain, type ChangeChoice } from '../../sim/stats.ts';
import { t } from '../../sim/text/translate.ts';
import { chartStats } from '../../sim/world/character.ts';
import type { PlayerState, World } from '../../sim/world/types.ts';

const STUDY = { percent: 100, digits: 2, seconds: 3 } as const;

export interface StudyBuild {
  readonly allocated: readonly string[];
  readonly stats: StatBlock;
}

export interface StudyTake extends StudyBuild {
  readonly skill: SkillDef;
}

export interface StudyValue {
  readonly label: string;
  readonly before: string;
  readonly after: string;
}

export interface SkillStudy {
  readonly example?: boolean;
  readonly before: StudyTake | null;
  readonly after: StudyTake | null;
  readonly values: readonly StudyValue[];
}

function display(value: number, unit: string): string {
  const digits: number = unit === 's' ? STUDY.seconds : STUDY.digits;
  return `${Number(value.toFixed(digits))}${unit}`;
}

export function skillMeasures(world: World, take: StudyTake): string {
  const { skill } = take;
  const shape = skill.delivery;
  const facts: string[] = [];
  if ('reach' in shape && shape.reach > 0) facts.push(t('Reach {value}', { value: display(shape.reach, ' m') }));
  if ('range' in shape && shape.range > 0) facts.push(t('Range {value}', { value: display(shape.range, ' m') }));
  if ('radius' in shape && shape.radius > 0) facts.push(t('Radius {value}', { value: display(shape.radius, ' m') }));
  if ('distance' in shape && shape.distance > 0) facts.push(t('Distance {value}', { value: display(shape.distance, ' m') }));
  if ('length' in shape && shape.length > 0) facts.push(t('Length {value}', { value: display(shape.length, ' m') }));
  if (skill.press?.type === 'travel' && skill.press.land !== null) {
    const { content, player } = world;
    const base: SkillDef | undefined = content.skills.get(skill.press.land);
    if (base !== undefined) {
      const powers = heldPowers(content, player.equipped, player.powers);
      const impact = resolveLeft(content, skill, base, take.allocated, powers, player.wielding, player.level).delivery;
      if ('radius' in impact && impact.radius > 0) facts.push(t('Landing radius {value}', { value: display(impact.radius, ' m') }));
    }
  }
  if (skill.manaCost > 0) facts.push(t('{value} mana', { value: display(skill.manaCost, '') }));
  if (skill.cooldown > 0) facts.push(t('Cooldown {value}', { value: display(skill.cooldown, 's') }));
  return facts.join(' · ');
}

function difference(values: StudyValue[], label: string, left: number, right: number, unit: string = ''): void {
  const before: string = display(left, unit);
  const after: string = display(right, unit);
  if (before !== after) values.push({ label, before, after });
}

function changes(before: StudyTake, after: StudyTake): StudyValue[] {
  const first: SkillDef = before.skill;
  const next: SkillDef = after.skill;
  const a = first.delivery;
  const b = next.delivery;
  const rows: StudyValue[] = [];
  if ('reach' in a && 'reach' in b) difference(rows, t('Reach'), a.reach, b.reach, ' m');
  if ('range' in a && 'range' in b) difference(rows, t('Range'), a.range, b.range, ' m');
  if ('radius' in a && 'radius' in b) difference(rows, t('Radius'), a.radius, b.radius, ' m');
  if ('width' in a && 'width' in b) difference(rows, t('Width'), a.width, b.width, ' m');
  if ('length' in a && 'length' in b) difference(rows, t('Length'), a.length, b.length, ' m');
  if ('distance' in a && 'distance' in b) difference(rows, t('Distance'), a.distance, b.distance, ' m');
  if ('duration' in a && 'duration' in b) difference(rows, t('Duration'), a.duration, b.duration, 's');
  if (a.type === 'chain' && b.type === 'chain') {
    difference(rows, t('Jumps'), a.jumps, b.jumps);
    difference(rows, t('Jump range'), a.jumpRange, b.jumpRange, ' m');
    difference(rows, t('Falloff'), a.falloff * STUDY.percent, b.falloff * STUDY.percent, '%');
  }
  if (a.type === 'projectile' && b.type === 'projectile') {
    difference(rows, t('Projectiles'), a.count, b.count);
    difference(rows, t('Fan'), a.fan ?? 0, b.fan ?? 0);
    difference(rows, t('Pierce'), a.pierce, b.pierce);
    difference(rows, t('Spread'), a.spreadDegrees, b.spreadDegrees, '°');
  }
  if (a.type === 'area' && b.type === 'area') difference(rows, t('Fork length'), a.fork?.length ?? 0, b.fork?.length ?? 0, ' m');
  if (a.type === 'summon' && b.type === 'summon') {
    difference(rows, t('Summons'), a.count, b.count);
    difference(rows, t('Lifetime'), a.lifetime, b.lifetime, 's');
  }
  if (first.momentum !== null && next.momentum !== null) {
    difference(rows, t('Momentum cap'), first.momentum.cap, next.momentum.cap);
    difference(rows, t('Grace'), first.momentum.grace, next.momentum.grace, 's');
    difference(rows, t('Steady'), first.momentum.steady, next.momentum.steady);
    difference(rows, t('Life per hit'), first.momentum.lifePerHit, next.momentum.lifePerHit);
  }
  if (first.press?.type === 'travel' && next.press?.type === 'travel') difference(rows, t('Travel time'), first.press.max, next.press.max, 's');
  difference(rows, t('Mana cost'), first.manaCost, next.manaCost);
  difference(rows, t('Cooldown'), first.cooldown, next.cooldown, 's');
  difference(rows, t('Knockback'), first.knockback, next.knockback);
  difference(rows, t('Stagger'), first.stagger, next.stagger, 's');
  difference(rows, t('Life on hit'), first.lifeOnHit, next.lifeOnHit);
  difference(rows, t('Life leech'), first.leech * STUDY.percent, next.leech * STUDY.percent, '%');
  difference(rows, t('Echo delay'), first.echo, next.echo, 's');
  difference(rows, t('Average hit'), expectedHit(before.stats, first), expectedHit(after.stats, next));
  return rows;
}

function statChanges(before: StudyBuild, after: StudyBuild): StudyValue[] {
  const result: StudyValue[] = [];
  for (const id of STAT_IDS) {
    if (before.stats[id] === after.stats[id]) continue;
    const percent: boolean = isRatio(id, 'add');
    const scale: number = percent ? STUDY.percent : 1;
    difference(result, statLabel(id), before.stats[id] * scale, after.stats[id] * scale, percent ? '%' : '');
  }
  return result;
}

function examples(content: Content, player: PlayerState, mods: readonly SkillMod[]): Set<string> {
  const picks: Set<string> = new Set<string>();
  if (mods.length === 0) return picks;
  for (const id of [...player.bar, ...player.learned]) if (id !== null) picks.add(id);
  for (const { target } of mods) {
    if (target.type === 'skill') picks.add(target.skill);
    else {
      const group: ChartGroup | undefined = content.chart.groups.find((entry: ChartGroup): boolean => entry.id === target.group);
      for (const id of group?.skills ?? []) picks.add(id);
    }
  }
  return picks;
}

export function studyNode(content: Content, node: SkillTreeNodeDef, form: string | null): SkillTreeNodeDef {
  if (form === null || node.unlock === form || node.variants.some((entry: SkillVariant): boolean => entry.becomes === form)) return node;
  return content.skillTree.find((other: SkillTreeNodeDef): boolean => other.variants.some((entry: SkillVariant): boolean => entry.becomes === form)) ?? node;
}

export function studyPoint(world: World, selected: SkillTreeNodeDef, form: string | null = null): SkillStudy {
  const { player, content } = world;
  const node: SkillTreeNodeDef = studyNode(content, selected, form);
  const without: readonly string[] = player.allocated.filter((id: string): boolean => id !== node.id);
  const withPoint: readonly string[] = player.allocated.includes(node.id) ? [...player.allocated] : [...without, node.id];
  const left: StudyBuild = { allocated: without, stats: chartStats(world, player, without) };
  const right: StudyBuild = { allocated: withPoint, stats: chartStats(world, player, withPoint) };
  const stats: StudyValue[] = statChanges(left, right);
  const powers: readonly PowerDef[] = heldPowers(content, player.equipped, player.powers);
  const worn: readonly SkillVariant[] = wornVariants(content, player.equipped);
  const take = (base: SkillDef, build: StudyBuild, choices: ChangeChoice = player.changes): StudyTake => ({
    ...build,
    skill: resolveSkill(content, base, build.allocated, powers, worn, player.wielding, choices, player.level, build.stats),
  });
  const change: SkillVariant | undefined = form === null
    ? node.variants.find((entry: SkillVariant): boolean => worn.some((item: SkillVariant): boolean => item.becomes === entry.skill)) ?? node.variants[0]
    : node.variants.find((entry: SkillVariant): boolean => entry.becomes === form);
  if (change !== undefined) {
    const original: SkillDef | undefined = content.skills.get(change.skill);
    const shaped: SkillDef | undefined = content.skills.get(change.becomes);
    if (original !== undefined && shaped !== undefined) {
      const choices: ChangeChoice = { ...player.changes, [change.skill]: change.becomes };
      const roots: Set<string | null> = new Set([...player.bar, ...player.learned, original.id]);
      for (const id of roots) {
        const root: SkillDef | undefined = id === null ? undefined : content.skills.get(id);
        if (root === undefined) continue;
        const path: readonly string[] = variantChain(content, root, withPoint, powers, worn, player.wielding, choices).through;
        if (!path.includes(change.becomes) || !path.includes(change.skill)) continue;
        const before: StudyTake = take(root, left);
        const after: StudyTake = take(root, right, choices);
        if (before.skill.form !== after.skill.form) return { before, after, values: [...changes(before, after), ...stats] };
      }
      const before: StudyTake = { ...left, skill: resolveSkill(content, original, without, [], [], player.wielding, {}, player.level, left.stats) };
      const after: StudyTake = { ...right, skill: resolveSkill(content, shaped, withPoint, [], [], player.wielding, {}, player.level, right.stats) };
      return { example: true, before, after, values: [...changes(before, after), ...stats] };
    }
  }
  const unlock: string | null = form ?? node.unlock;
  const learned: SkillDef | undefined = unlock === null ? undefined : content.skills.get(unlock);
  if (learned !== undefined) return { before: null, after: take(learned, right), values: stats };
  const mods: readonly SkillMod[] = masteredPlace(node, masteryCount(content, node, withPoint)).skillMods;
  for (const id of examples(content, player, mods)) {
    const base: SkillDef | undefined = content.skills.get(id);
    if (base === undefined) continue;
    const path: readonly string[] = variantChain(content, base, withPoint, powers, worn, player.wielding, player.changes).through;
    if (!mods.some((mod: SkillMod): boolean => modTargets(content, mod, path))) continue;
    const before: StudyTake = take(base, left);
    const after: StudyTake = take(base, right);
    const delta: StudyValue[] = changes(before, after);
    if (delta.length > 0) return { before, after, values: [...delta, ...stats] };
  }
  return { before: null, after: null, values: stats };
}
