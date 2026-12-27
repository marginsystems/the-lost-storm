import type { Content, ItemSlot, PowerDef, SkillDef, SkillTreeNodeDef, SkillVariant, StanceMod, StatBlock, StatMod } from './content/types.ts';
import { ITEM_SLOTS } from './content/types.ts';
import type { DeepVow } from './content/vow-types.ts';
import { allocatedNodes, applySkillStats, finishStats, inAllocationOrder, preStatsSkill, staticStatPrefix } from './stats.ts';
import type { ChangeChoice, StatPrefix } from './stats.ts';
import type { EmpowerState, Equipment, ItemInstance, PlayerState } from './world/types.ts';
import { sameVows } from './world/vow-rules.ts';

export interface HeroBuildSnapshot {
  readonly content: Content;
  readonly level: number;
  readonly wielding: string | null;
  readonly worn: readonly (ItemInstance | null)[];
  readonly allocated: readonly string[];
  readonly changes: ChangeChoice;
  readonly empowers: readonly EmpowerState[];
  readonly sworn: readonly DeepVow[];
  readonly placed: readonly SkillTreeNodeDef[];
  readonly ordered: readonly SkillTreeNodeDef[];
  readonly stances: readonly StanceMod[];
  readonly prefix: StatPrefix;
  readonly powers: readonly PowerDef[];
  readonly variants: readonly SkillVariant[];
  readonly preSkills: Map<string, SkillDef>;
}

const HERO_CACHE: WeakMap<PlayerState, HeroBuildSnapshot> = new WeakMap<PlayerState, HeroBuildSnapshot>();

function sameWorn(cached: readonly (ItemInstance | null)[], equipped: Equipment): boolean {
  for (let index: number = 0; index < ITEM_SLOTS.length; index += 1) {
    const slot: ItemSlot | undefined = ITEM_SLOTS[index];
    if (slot === undefined || cached[index] !== equipped[slot]) return false;
  }
  return true;
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let index: number = 0; index < a.length; index += 1) if (a[index] !== b[index]) return false;
  return true;
}

function sameEmpowers(a: readonly EmpowerState[], b: readonly EmpowerState[]): boolean {
  if (a.length !== b.length) return false;
  for (let index: number = 0; index < a.length; index += 1) if (a[index] !== b[index]) return false;
  return true;
}

function sameChanges(a: ChangeChoice, b: ChangeChoice): boolean {
  if (a === b) return true;
  const keysA: readonly string[] = Object.keys(a);
  const keysB: readonly string[] = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) if (a[key] !== b[key]) return false;
  return true;
}

export function heroBuild(content: Content, player: PlayerState, powersOf: () => readonly PowerDef[], variantsOf: () => readonly SkillVariant[]): HeroBuildSnapshot {
  const cached: HeroBuildSnapshot | undefined = HERO_CACHE.get(player);
  const sworn: readonly DeepVow[] = player.powers.sworn ?? [];
  if (
    cached !== undefined
    && cached.content === content
    && cached.level === player.level
    && cached.wielding === player.wielding
    && sameWorn(cached.worn, player.equipped)
    && sameList(cached.allocated, player.allocated)
    && sameChanges(cached.changes, player.changes)
    && sameEmpowers(cached.empowers, player.powers.empowers)
    && sameVows(cached.sworn, sworn)
  ) {
    return cached;
  }
  const placed: readonly SkillTreeNodeDef[] = allocatedNodes(content, player.allocated, player.wielding);
  const ordered: readonly SkillTreeNodeDef[] = inAllocationOrder(placed, player.allocated);
  const stances: readonly StanceMod[] = placed.flatMap((node: SkillTreeNodeDef): readonly StanceMod[] => node.stances);
  const prefix: StatPrefix = staticStatPrefix(content, player.level, player.equipped, placed);
  const snapshot: HeroBuildSnapshot = {
    content,
    level: player.level,
    wielding: player.wielding,
    worn: ITEM_SLOTS.map((slot: ItemSlot): ItemInstance | null => player.equipped[slot]),
    allocated: [...player.allocated],
    changes: { ...player.changes },
    empowers: [...player.powers.empowers],
    sworn: [...sworn],
    placed,
    ordered,
    stances,
    prefix,
    powers: powersOf(),
    variants: variantsOf(),
    preSkills: new Map<string, SkillDef>(),
  };
  HERO_CACHE.set(player, snapshot);
  return snapshot;
}

export function resolveCachedPre(build: HeroBuildSnapshot, spell: SkillDef): SkillDef {
  const known: SkillDef | undefined = build.preSkills.get(spell.id);
  if (known !== undefined) return known;
  const made: SkillDef = preStatsSkill(build.content, spell, build.placed, build.ordered, build.allocated, build.powers, build.variants, build.wielding, build.changes, build.level);
  build.preSkills.set(spell.id, made);
  return made;
}

export function resolveCachedSkill(build: HeroBuildSnapshot, base: SkillDef, stats: StatBlock | undefined): SkillDef {
  return applySkillStats(build.content, resolveCachedPre(build, base), build.placed, build.allocated, build.powers, build.wielding, build.level, stats, (spell: SkillDef): SkillDef => resolveCachedPre(build, spell));
}

export function cachedStats(build: HeroBuildSnapshot, extra: readonly StatMod[]): StatBlock {
  return finishStats(build.content, build.prefix, extra);
}
