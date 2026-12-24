import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, SkillTreeNodeDef } from '../../sim/content/types.ts';
import { findNode } from '../../sim/progression.ts';
import { must } from '../../test/support.ts';
import { stepsFrom } from './chart-steps.ts';
import { matchedPlaces } from './tree-match.ts';

const content: Content = loadContent();
const FAR: readonly string[] = ['blade_wind_far', 'echo_storm_far', 'stone_echo_far', 'storm_blade_far', 'wind_stone_far'];

function found(query: string, allocated: readonly string[] = []): readonly string[] {
  return must(matchedPlaces(content, allocated, query), query);
}

function nameOf(id: string | undefined): string {
  return must(findNode(content, id ?? ''), id ?? 'a place').name;
}

function renamed(name: string): Content {
  return { ...content, skillTree: content.skillTree.map((node: SkillTreeNodeDef): SkillTreeNodeDef => (node.id === 'storm_blade_far' ? { ...node, name } : node)) };
}

void test('a search finds places by name, effect, path or the skill a place changes, and a short query finds nothing to dim', (): void => {
  assert.equal(matchedPlaces(content, [], ''), null);
  assert.equal(matchedPlaces(content, [], 'a'), null);
  assert.ok(found('Forked').includes('forked_bolt'));
  assert.ok(found('storm bolt').includes('storm_lance'));
  assert.ok(found('the turning tide').includes('heavy_hands'));
  const life: readonly string[] = found('maximum life');
  assert.ok(life.includes('tempered_body') && !life.includes('forked_bolt'));
  assert.deepEqual(found('zzzz'), []);
});

void test('five places of one name are all found, the closest to what is held first', (): void => {
  const held: readonly string[] = ['storm_storm_bolt'];
  const all: readonly string[] = found('far crossing', held).slice(0, 5);
  assert.deepEqual(all.toSorted(), FAR);
  const steps: ReadonlyMap<string, number> = stepsFrom(content, held);
  const near: readonly number[] = all.map((id: string): number => steps.get(id) ?? 0);
  assert.deepEqual(near, near.toSorted((a: number, b: number): number => a - b));
});

void test('a place that carries the words as its name comes before one that only mentions them', (): void => {
  for (const node of content.skillTree) {
    const first: string = nameOf(found(node.name)[0]);
    assert.equal(first.toLowerCase(), node.name.toLowerCase(), node.id);
  }
});

void test('names that start with the words come before names that hold them, and both before descriptions', (): void => {
  const ranks: readonly number[] = found('storm').map((id: string): number => {
    const name: string = nameOf(id).toLowerCase();
    if (name === 'storm') return 0;
    if (name.startsWith('storm')) return 1;
    return name.includes('storm') ? 2 : 3;
  });
  assert.deepEqual(ranks, ranks.toSorted((a: number, b: number): number => a - b));
  assert.ok(ranks.includes(1) && ranks.includes(3));
});

void test('a name written in another script is found, one sign long where one sign is a word', (): void => {
  assert.deepEqual(matchedPlaces(renamed('Дальнее перекрестье'), [], 'перекрестье'), ['storm_blade_far']);
  assert.deepEqual(matchedPlaces(renamed('遠い渡り'), [], '渡'), ['storm_blade_far']);
  assert.equal(matchedPlaces(renamed('Дальнее'), [], 'д'), null);
});

void test('a curly apostrophe finds what a straight one does', (): void => {
  const node: SkillTreeNodeDef = must(content.skillTree.find((entry: SkillTreeNodeDef): boolean => entry.name.includes("'")), 'a name with an apostrophe');
  assert.equal(found(node.name.replaceAll("'", '\u2019'))[0], found(node.name)[0]);
});
