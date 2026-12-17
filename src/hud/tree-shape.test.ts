import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, SkillDef, SkillMod, SkillTreeNodeDef, StatMod } from '../../sim/content/types.ts';
import { elementalTarget, PLACE_SHAPES, placeShape } from './tree-shape.ts';
import type { PlaceShape } from './tree-shape.ts';

const content: Content = loadContent();

function shaped(shape: PlaceShape): SkillTreeNodeDef[] {
  return content.skillTree.filter((node: SkillTreeNodeDef): boolean => placeShape(content, node) === shape);
}

void test('every shape names a kind of place the shipped tree really has', (): void => {
  for (const shape of PLACE_SHAPES) assert.ok(shaped(shape).length >= 10, `${shape} marks ${shaped(shape).length} places`);
});

void test('a place whose first gift is life wears the heart, armour the shield and mana the drop', (): void => {
  for (const node of content.skillTree) {
    const first: StatMod | undefined = node.statMods[0];
    if (first === undefined || first.value <= 0 || node.unlock !== null || node.kind === 'keystone' || node.variants.length > 0) continue;
    if (first.stat === 'maxLife') assert.equal(placeShape(content, node), 'heart', node.id);
    if (first.stat === 'armour') assert.equal(placeShape(content, node), 'shield', node.id);
    if (first.stat === 'maxMana') assert.equal(placeShape(content, node), 'drop', node.id);
  }
});

void test('a skill square, a keystone and a place that turns a skill keep their own look', (): void => {
  for (const node of content.skillTree) {
    if (node.unlock === null && node.kind !== 'keystone' && node.variants.length === 0) continue;
    assert.equal(placeShape(content, node), null, node.id);
  }
});

void test('damage for skills that are mostly fire, frost, lightning or shadow is a flame, and plain weapon damage is an edge', (): void => {
  const fire: SkillDef | undefined = [...content.skills.values()].find((skill: SkillDef): boolean => skill.element === 'fire');
  const physical: SkillDef | undefined = [...content.skills.values()].find((skill: SkillDef): boolean => skill.element === 'physical');
  assert.ok(fire !== undefined && physical !== undefined);
  assert.equal(elementalTarget(content, { type: 'skill', skill: fire.id }), true);
  assert.equal(elementalTarget(content, { type: 'skill', skill: physical.id }), false);
  for (const node of shaped('flame')) assert.ok(node.skillMods.some((mod: SkillMod): boolean => mod.field === 'damagePercent' && elementalTarget(content, mod.target)), node.id);
});

void test('every shape has a mask in the stylesheet, and the shaped layers move on the spring tokens', (): void => {
  const css: string = readFileSync(new URL('./tree-shape.css', import.meta.url), 'utf8');
  for (const shape of PLACE_SHAPES) assert.match(css, new RegExp(`\\.tree-socket\\.shape-${shape} \\{\\s+--place-shape: url\\("data:image/svg\\+xml,`));
  assert.match(css, /transition: background-color var\(--spring-smooth-ms\) var\(--spring-smooth\)/);
});
