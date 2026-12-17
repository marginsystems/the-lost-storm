import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import type { Content, SkillTreeNodeDef } from './content/types.ts';
import { placeLinks, startingPlaces } from './progression.ts';

const content: Content = loadContent();

function place(id: string): SkillTreeNodeDef {
  return must(content.skillTree.find((node: SkillTreeNodeDef): boolean => node.id === id), id);
}

function unlockerOf(skill: string): string {
  return must(content.skillTree.find((node: SkillTreeNodeDef): boolean => node.unlock === skill), skill).id;
}

function reachableWithout(target: string, blocked: string): boolean {
  const links: ReadonlyMap<string, readonly string[]> = placeLinks(content);
  const seen: Set<string> = new Set<string>([blocked]);
  const queue: string[] = startingPlaces(content).filter((id: string): boolean => id !== blocked);
  for (const id of queue) seen.add(id);
  for (let index: number = 0; index < queue.length; index += 1) {
    const at: string | undefined = queue[index];
    if (at === target) return true;
    for (const next of at === undefined ? [] : (links.get(at) ?? [])) {
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return false;
}

void test('the fire path unlocks Inferno, and no place teaches Fire Slam or Firewall any more', (): void => {
  assert.equal(place('stone_fire_burst').unlock, 'inferno');
  assert.equal(content.skillTree.some((node: SkillTreeNodeDef): boolean => node.unlock === 'fire_slam' || node.unlock === 'firewall'), false);
  assert.equal(content.chart.retired.skills.get('fire_slam'), 'inferno');
  assert.equal(content.chart.retired.skills.get('firewall'), 'inferno');
});

void test('Flashover is reached only through the place that unlocks the skill it changes', (): void => {
  const node: SkillTreeNodeDef = place('stone_flashover');
  const base: string = must(node.variants[0], 'stone_flashover').skill;
  const gate: string = unlockerOf(base);
  assert.deepEqual(node.requires, [gate]);
  assert.equal(reachableWithout('stone_flashover', gate), false);
});
