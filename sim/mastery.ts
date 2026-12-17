import type { Content, PlaceMastery, SkillMod, SkillTreeNodeDef, StatMod } from './content/types.ts';
import { heldInSpecialty, specialtyPlaces } from './specialty.ts';

function scaledStat(mod: StatMod, count: number): StatMod {
  return { ...mod, value: mod.value * count };
}

function scaledSkill(mod: SkillMod, count: number): SkillMod {
  return { ...mod, value: mod.value * count };
}

export function masteredPlace(node: SkillTreeNodeDef, count: number): SkillTreeNodeDef {
  const mastery: PlaceMastery | null = node.mastery;
  if (mastery === null || count <= 0) return node;
  return {
    ...node,
    statMods: [...node.statMods, ...mastery.statMods.map((mod: StatMod): StatMod => scaledStat(mod, count))],
    skillMods: [...node.skillMods, ...mastery.skillMods.map((mod: SkillMod): SkillMod => scaledSkill(mod, count))],
  };
}

export function masteryCount(content: Content, node: SkillTreeNodeDef, allocated: readonly string[]): number {
  if (node.mastery === null || node.specialty === null) return 0;
  return heldInSpecialty(content, allocated, node.specialty);
}

export function masteryReach(content: Content, node: SkillTreeNodeDef, points: number): number {
  if (node.mastery === null || node.specialty === null) return 0;
  return Math.min(points, specialtyPlaces(content, node.specialty).length);
}
