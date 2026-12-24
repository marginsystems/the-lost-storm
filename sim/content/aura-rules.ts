import type { SkillTarget } from './chart-types.ts';
import { targetProblem } from './power-rules.ts';
import type { AreaAura, AreaExposure } from './shape-types.ts';
import type { Content, SkillDef, SkillMod, WeaponGroup } from './types.ts';

function auraTargets(aura: AreaAura): readonly SkillTarget[] {
  return [...aura.skillMods.map((mod: SkillMod): SkillTarget => mod.target), ...aura.exposes.map((exposure: AreaExposure): SkillTarget => exposure.target)];
}

function auraWeapons(aura: AreaAura): readonly string[] {
  const named: readonly (string | undefined)[] = [aura.wielded?.weapon, ...aura.exposes.map((exposure: AreaExposure): string | undefined => exposure.weapon)];
  return named.filter((weapon: string | undefined): weapon is string => weapon !== undefined);
}

export function auraProblems(content: Content): readonly string[] {
  const problems: string[] = [];
  const weapons: ReadonlySet<string> = new Set<string>(content.chart.weaponGroups.map((group: WeaponGroup): string => group.id));
  for (const skill of content.skills.values()) {
    const aura: AreaAura | null = auraOf(skill);
    if (aura === null) continue;
    for (const target of auraTargets(aura)) {
      const problem: string | null = targetProblem(content, `skill ${skill.id}'s aura`, target);
      if (problem !== null) problems.push(problem);
    }
    for (const weapon of auraWeapons(aura)) if (!weapons.has(weapon)) problems.push(`skill ${skill.id}'s aura names unknown weapon group ${weapon}`);
  }
  return problems;
}

export function auraOf(skill: SkillDef): AreaAura | null {
  return skill.delivery.type === 'area' ? skill.delivery.aura : null;
}
