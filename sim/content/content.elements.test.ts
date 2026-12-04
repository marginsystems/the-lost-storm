import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content.ts';
import type { ChartGroup, Content, SkillElement } from './types.ts';

const shipped: Content = loadContent();
const GROUP_ELEMENTS: Readonly<Record<string, SkillElement>> = { lightning: 'storm', fire: 'fire', shadow: 'shadow' };

void test('every skill in an elemental skill group carries that element', (): void => {
  for (const group of shipped.chart.groups) {
    const element: SkillElement | undefined = GROUP_ELEMENTS[group.id];
    if (element === undefined) continue;
    for (const id of group.skills) assert.equal(shipped.skills.get(id)?.element, element, `${id} in ${group.id}`);
  }
  assert.ok(shipped.chart.groups.some((group: ChartGroup): boolean => group.id in GROUP_ELEMENTS));
});

void test('a skill with no element of its own takes its damage type', (): void => {
  assert.equal(shipped.skills.get('cleave')?.element, 'physical');
  assert.equal(shipped.skills.get('first_toll')?.element, 'frost');
});
