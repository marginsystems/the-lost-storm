import type { AreaIgnite } from './shape-types.ts';
import { targetProblem } from './power-rules.ts';
import type { Content, SkillDef, WeaponGroup } from './types.ts';

function igniteOf(skill: SkillDef): readonly AreaIgnite[] {
  return skill.delivery.type === 'area' ? (skill.delivery.ignites ?? []) : [];
}

export function igniteProblems(content: Content): readonly string[] {
  const problems: string[] = [];
  const weapons: ReadonlySet<string> = new Set<string>(content.chart.weaponGroups.map((group: WeaponGroup): string => group.id));
  for (const skill of content.skills.values()) {
    const ignites: readonly AreaIgnite[] = igniteOf(skill);
    if (ignites.length > 0 && skill.burn === null) problems.push(`skill ${skill.id}'s area sets alight without a burn of its own`);
    for (const { target, weapon } of ignites) {
      const problem: string | null = targetProblem(content, `skill ${skill.id}'s area`, target);
      if (problem !== null) problems.push(problem);
      if (!weapons.has(weapon)) problems.push(`skill ${skill.id}'s area names unknown weapon group ${weapon}`);
    }
  }
  return problems;
}
