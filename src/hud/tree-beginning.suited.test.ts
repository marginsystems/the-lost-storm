import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import type { Beginning } from './tree-beginning.ts';
import { beginnings, skillWords, suitedFirst } from './tree-beginning.ts';

const content: Content = loadContent();

function order(held: string | null): readonly Beginning[] {
  return suitedFirst(beginnings(content, held), (choice: Beginning): boolean => choice.suits);
}

const idOf = (choice: Beginning): string => choice.node.id;

void test('the skill for the weapon in hand comes first, and the others keep their order around it', (): void => {
  const plain: readonly string[] = beginnings(content, null).map(idOf);
  for (const group of content.chart.weaponGroups) {
    const ordered: readonly Beginning[] = order(group.id);
    const first: Beginning = must(ordered[0], group.id);
    assert.equal(first.path.id, group.path);
    const start: number = plain.indexOf(first.node.id);
    assert.deepEqual(ordered.map(idOf), [...plain.slice(start), ...plain.slice(0, start)]);
  }
});

void test('with empty hands the order is the old one', (): void => {
  assert.deepEqual(order(null).map(idOf), beginnings(content, null).map(idOf));
});

void test('every first card says what its skill does, in the shorter of the words the game has for it', (): void => {
  for (const { node } of beginnings(content, null)) {
    const skill = node.unlock === null ? undefined : content.skills.get(node.unlock);
    assert.ok(skill !== undefined, node.id);
    const words: string = skillWords(content, node);
    assert.ok(words.length > 0 && words.length <= Math.min(skill.description.length, node.description.length), node.id);
    assert.ok([skill.description, node.description].includes(words), node.id);
    assert.equal(node.name, skill.name);
  }
});
