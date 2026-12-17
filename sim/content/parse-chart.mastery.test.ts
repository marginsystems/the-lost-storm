import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content.ts';
import { chartProblems } from './parse-chart.ts';
import type { Content, PlaceMastery, SkillTreeNodeDef } from './types.ts';

const content: Content = loadContent();

function withMastery(id: string, mastery: PlaceMastery): Content {
  const node: SkillTreeNodeDef | undefined = content.skillTree.find((place: SkillTreeNodeDef): boolean => place.id === id);
  if (node === undefined) throw new Error(id);
  return { ...content, skillTree: [...content.skillTree.filter((place: SkillTreeNodeDef): boolean => place.id !== id), { ...node, mastery }] };
}

void test('a mastery that names an unknown skill or group is a chart problem', (): void => {
  const skill: Content = withMastery('kiln_firebreak', { statMods: [], skillMods: [{ target: { type: 'skill', skill: 'no_such_skill' }, field: 'damagePercent', value: 0.01 }] });
  assert.ok(chartProblems(skill).some((problem: string): boolean => problem.includes('no_such_skill')), chartProblems(skill).join('\n'));
  const group: Content = withMastery('kiln_firebreak', { statMods: [], skillMods: [{ target: { type: 'group', group: 'no_such_group' }, field: 'damagePercent', value: 0.01 }] });
  assert.ok(chartProblems(group).some((problem: string): boolean => problem.includes('no_such_group')), chartProblems(group).join('\n'));
});
