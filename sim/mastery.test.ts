import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content/content.ts';
import type { Content, SkillTreeNodeDef } from './content/types.ts';
import { masteredPlace, masteryCount, masteryReach } from './mastery.ts';
import { specialtyPlaces } from './specialty.ts';

const content: Content = loadContent();
const PLACE: SkillTreeNodeDef = {
  id: 'test_capstone',
  name: 'Capstone',
  description: '',
  icon: 'focus',
  kind: 'keystone',
  path: 'stone',
  column: 0,
  row: 0,
  requires: [],
  statMods: [{ stat: 'maxLife', op: 'add', value: 5 }],
  skillMods: [],
  variants: [],
  unlock: null,
  weapon: null,
  triggers: [],
  stances: [],
  cluster: null,
  common: null,
  specialty: 'kiln',
  mastery: { statMods: [{ stat: 'armour', op: 'percent', value: 0.01 }], skillMods: [{ target: { type: 'group', group: 'fire' }, field: 'damagePercent', value: 0.005 }] },
};

void test('a mastery adds its mods once for every place counted, after the place\'s own', (): void => {
  const mastered: SkillTreeNodeDef = masteredPlace(PLACE, 20);
  assert.deepEqual(mastered.statMods, [{ stat: 'maxLife', op: 'add', value: 5 }, { stat: 'armour', op: 'percent', value: 0.2 }]);
  assert.equal(mastered.skillMods.length, 1);
  assert.ok(Math.abs((mastered.skillMods[0]?.value ?? 0) - 0.1) < 1e-9);
});

void test('a place with no mastery, or none counted, is left as it is', (): void => {
  assert.equal(masteredPlace(PLACE, 0), PLACE);
  const plain: SkillTreeNodeDef = { ...PLACE, mastery: null };
  assert.equal(masteredPlace(plain, 30), plain);
  assert.equal(masteryCount(content, plain, ['kiln_1']), 0);
});

void test('a mastery counts every held place of its own specialty once, and no other', (): void => {
  const kiln: readonly string[] = specialtyPlaces(content, 'kiln').slice(0, 6).map((node: SkillTreeNodeDef): string => node.id);
  const hearth: readonly string[] = specialtyPlaces(content, 'hearth').slice(0, 4).map((node: SkillTreeNodeDef): string => node.id);
  assert.equal(masteryCount(content, PLACE, [...kiln, ...hearth, ...kiln.slice(0, 2), 'stone_thunderclap']), 6);
});

void test('the most a mastery can count is the smaller of the points spent and its specialty', (): void => {
  assert.equal(masteryReach(content, PLACE, 10), 10);
  assert.equal(masteryReach(content, PLACE, 999), specialtyPlaces(content, 'kiln').length);
  assert.equal(masteryReach(content, { ...PLACE, mastery: null }, 999), 0);
});
