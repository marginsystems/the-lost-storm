import { activeBoons, boonStatMods } from './boons.ts';
import type { Content, PlayerBoonDef, SkillDef, SkillMod, SkillTreeNodeDef, StatBlock, StatId, StatMod } from './content/types.ts';
import { ITEM_SLOTS } from './content/types.ts';
import { emptyEquipment, itemMods } from './items.ts';
import { describeMod, describeSkillMod } from './stat-text.ts';
import { armourReduction, armourScaleAt, computeStats, damagePerSecond, skillCycle } from './stats.ts';
import { listText, t } from './text/translate.ts';
import { xpToNextLevel } from './progression.ts';
import { heldGroup, heldPlace } from './weapons.ts';
import { temperMods } from './world/run-temper.ts';
import type { TemperRanks } from './world/run-types.ts';
import type { Equipment, PlayerState } from './world/types.ts';

export interface Figure {
  readonly total: number;
  readonly base: number;
  readonly gear: number;
  readonly tree: number;
}

export interface SkillOffence {
  readonly id: string;
  readonly name: string;
  readonly hitMin: number;
  readonly hitMax: number;
  readonly cycle: number;
  readonly manaCost: number;
  readonly perSecond: number;
  readonly weaponPercent: number;
}

export type BonusSource = 'gear' | 'tree';

export interface SheetBonus {
  readonly source: BonusSource;
  readonly text: string;
}

export interface CharacterSheet {
  readonly level: number;
  readonly xp: number;
  readonly xpToNext: number;
  readonly atMaxLevel: boolean;
  readonly figures: Readonly<Record<StatId, Figure>>;
  readonly armourReduction: number;
  readonly armourScale: number;
  readonly armourKnee: number;
  readonly armourCap: number;
  readonly skills: readonly SkillOffence[];
  readonly bonuses: readonly SheetBonus[];
}

export type SheetSubject = Pick<PlayerState, 'level' | 'xp' | 'equipped' | 'allocated' | 'skills'> & { readonly flags?: Readonly<Record<string, string>> };

function figures(total: StatBlock, base: StatBlock, treeOnly: StatBlock): Record<StatId, Figure> {
  const figure = (stat: StatId): Figure => ({ total: total[stat], base: base[stat], gear: total[stat] - treeOnly[stat], tree: treeOnly[stat] - base[stat] });
  return {
    maxLife: figure('maxLife'),
    maxMana: figure('maxMana'),
    lifeRegen: figure('lifeRegen'),
    manaRegen: figure('manaRegen'),
    damageMin: figure('damageMin'),
    damageMax: figure('damageMax'),
    damagePercent: figure('damagePercent'),
    attackSpeed: figure('attackSpeed'),
    critChance: figure('critChance'),
    critMultiplier: figure('critMultiplier'),
    moveSpeed: figure('moveSpeed'),
    armour: figure('armour'),
    goldFind: figure('goldFind'),
    stormResist: figure('stormResist'),
    frostResist: figure('frostResist'),
  };
}

function gearBonuses(content: Content, equipped: Equipment): SheetBonus[] {
  const sums: Map<string, StatMod> = new Map<string, StatMod>();
  for (const slot of ITEM_SLOTS) {
    const item = equipped[slot];
    if (item === null) continue;
    for (const mod of itemMods(content, item)) {
      const key: string = `${mod.stat}:${mod.op}`;
      const seen: StatMod | undefined = sums.get(key);
      sums.set(key, seen === undefined ? mod : { ...mod, value: seen.value + mod.value });
    }
  }
  return [...sums.values()].filter((mod: StatMod): boolean => mod.value !== 0).map((mod: StatMod): SheetBonus => ({ source: 'gear', text: describeMod(mod) }));
}

function treeBonuses(content: Content, allocated: readonly string[], held: string | null): SheetBonus[] {
  const bonuses: SheetBonus[] = [];
  for (const place of content.skillTree) {
    if (!allocated.includes(place.id)) continue;
    const node: SkillTreeNodeDef = heldPlace(place, held);
    const parts: string[] = [...node.statMods.map(describeMod), ...node.skillMods.map((mod: SkillMod): string => describeSkillMod(content, mod))];
    bonuses.push({ source: 'tree', text: parts.length === 0 ? node.name : t('{name}: {bonuses}', { name: node.name, bonuses: listText(parts) }) });
  }
  return bonuses;
}

export function skillOffence(stats: StatBlock, skill: SkillDef): SkillOffence {
  const scale: number = 1 + stats.damagePercent;
  return {
    id: skill.id,
    name: skill.name,
    hitMin: stats.damageMin * scale * skill.damage.weaponPercent + skill.damage.flatMin,
    hitMax: stats.damageMax * scale * skill.damage.weaponPercent + skill.damage.flatMax,
    cycle: skillCycle(stats, skill),
    manaCost: skill.manaCost,
    perSecond: damagePerSecond(stats, skill),
    weaponPercent: skill.damage.weaponPercent,
  };
}

function boonBonuses(content: Content, flags: Readonly<Record<string, string>> | undefined): SheetBonus[] {
  return activeBoons(content, flags).map((boon: PlayerBoonDef): SheetBonus => {
    const parts: string[] = [
      ...boon.statMods.map(describeMod),
      ...(boon.legendaryWeight > 1 ? [t('+{value}% Legendary drops', { value: Math.round((boon.legendaryWeight - 1) * 100) })] : []),
    ];
    return { source: 'tree', text: parts.length === 0 ? boon.name : t('{name}: {bonuses}', { name: boon.name, bonuses: listText(parts) }) };
  });
}

export function characterSheet(content: Content, subject: SheetSubject, temper?: TemperRanks, flags: Readonly<Record<string, string>> | null = subject.flags ?? null): CharacterSheet {
  const bare: Equipment = emptyEquipment();
  const activeFlags: Readonly<Record<string, string>> | undefined = flags ?? undefined;
  const extra: StatMod[] = [...(temper === undefined ? [] : temperMods(content.runTable.temper, temper)), ...boonStatMods(content, activeFlags)];
  const total: StatBlock = computeStats(content, subject.level, subject.equipped, subject.allocated, extra);
  const base: StatBlock = computeStats(content, subject.level, bare, []);
  const held: string | null = heldGroup(content, subject.equipped);
  const treeOnly: StatBlock = computeStats(content, subject.level, bare, subject.allocated, extra, held);
  const curve = content.player.xp;
  const temperBonuses: SheetBonus[] = temper === undefined
    ? []
    : content.runTable.temper.pillars.flatMap((pillar): SheetBonus[] => {
        const rank: number = temper[pillar.id];
        if (rank <= 0) return [];
        const parts: string[] = pillar.mods.map((mod: StatMod): string => describeMod({ ...mod, value: mod.value * rank }));
        return [{ source: 'tree', text: t('{name} ({rank}): {bonuses}', { name: pillar.name, rank, bonuses: listText(parts) }) }];
      });
  return {
    level: subject.level,
    xp: subject.xp,
    xpToNext: xpToNextLevel(curve, subject.level),
    atMaxLevel: subject.level >= curve.maxLevel,
    figures: figures(total, base, treeOnly),
    armourReduction: armourReduction(total.armour, content.player.resistance, subject.level),
    armourScale: armourScaleAt(content.player.resistance, subject.level),
    armourKnee: content.player.resistance.armourKnee,
    armourCap: content.player.resistance.armourCap,
    skills: subject.skills.filter((skill: SkillDef | null): skill is SkillDef => skill !== null && skill.delivery.type !== 'dash').map((skill: SkillDef): SkillOffence => skillOffence(total, skill)),
    bonuses: [...gearBonuses(content, subject.equipped), ...treeBonuses(content, subject.allocated, held), ...temperBonuses, ...boonBonuses(content, activeFlags)],
  };
}
