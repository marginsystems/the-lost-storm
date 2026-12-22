import { boonStatMods } from './boons.ts';
import type { ComboStep, Content, SkillBinding, SkillDef, StatBlock } from './content/types.ts';
import { wornPowers, wornVariants } from './powers.ts';
import type { SaveData } from './save.ts';
import { computeStats, expectedHit, resolveSkill, skillCycle } from './stats.ts';
import { heldGroup } from './weapons.ts';
import { temperMods } from './world/run-temper.ts';
import type { TemperRanks } from './world/run-types.ts';
import { stepSkill } from './world/skills.ts';
import { key } from './text/translate.ts';

export const LADDER = {
  ceiling: 1_000_000_000,
  mainBinding: 'mouse_left',
} as const;

export const DAMAGE_EXPLAINED: string = key('Damage per second of your main attack against an unarmoured target');

export const DAMAGE_NAME: string = key('Damage per second');

export type LadderSubject = Pick<SaveData, 'level' | 'equipped' | 'allocated' | 'changes' | 'bar'> & { readonly run?: { readonly temper: TemperRanks }; readonly flags?: Readonly<Record<string, string>> };

export interface LadderFigures {
  readonly damage: number;
  readonly life: number;
}

export function bounded(value: number): number {
  if (Number.isNaN(value) || value <= 0) return 0;
  return Math.floor(Math.min(LADDER.ceiling, value));
}

export function mainSlot(content: Content): number {
  const slot: number = content.player.skillBar.findIndex((binding: SkillBinding): boolean => binding.bindings.includes(LADDER.mainBinding));
  return slot < 0 ? 0 : slot;
}

export function mainAttack(content: Content, subject: LadderSubject, stats: StatBlock = computeStats(content, subject.level, subject.equipped, subject.allocated)): SkillDef | null {
  const slot: number = mainSlot(content);
  const id: string | null = subject.bar[slot] ?? content.player.skillBar[slot]?.skill ?? null;
  const base: SkillDef | undefined = id === null ? undefined : content.skills.get(id);
  if (base === undefined) return null;
  return resolveSkill(content, base, subject.allocated, wornPowers(content, subject.equipped), wornVariants(content, subject.equipped), heldGroup(content, subject.equipped), subject.changes, subject.level, stats);
}

export function chainOf(skill: SkillDef): readonly SkillDef[] {
  return [skill, ...(skill.combo?.steps ?? []).map((step: ComboStep): SkillDef => stepSkill(skill, step))];
}

export function sustainedDamage(stats: StatBlock, skill: SkillDef): number {
  const chain: readonly SkillDef[] = chainOf(skill);
  const hits: number = chain.reduce((sum: number, step: SkillDef): number => sum + expectedHit(stats, step), 0);
  const cycle: number = chain.reduce((sum: number, step: SkillDef): number => sum + skillCycle(stats, step), 0);
  return hits / cycle;
}

export function ladderFigures(content: Content, subject: LadderSubject): LadderFigures {
  const extra = [...(subject.run === undefined ? [] : temperMods(content.runTable.temper, subject.run.temper)), ...boonStatMods(content, subject.flags)];
  const stats: StatBlock = computeStats(content, subject.level, subject.equipped, subject.allocated, extra);
  const skill: SkillDef | null = mainAttack(content, subject, stats);
  return {
    damage: skill === null ? 0 : bounded(sustainedDamage(stats, skill)),
    life: bounded(stats.maxLife),
  };
}
