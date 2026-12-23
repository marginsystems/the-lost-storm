import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { placeLinks, startingPlaces } from '../../sim/progression.ts';
import type { Beginning, BeginningSpot } from './tree-beginning.ts';
import { beginningArea, beginningLayout, beginnings, beginningSpot } from './tree-beginning.ts';

const content: Content = loadContent();

void test('every starting place of the tree is offered once, with the path it begins', (): void => {
  const offered: readonly Beginning[] = beginnings(content, null);
  assert.deepEqual(offered.map((choice: Beginning): string => choice.node.id).toSorted(), startingPlaces(content).toSorted());
  assert.equal(new Set(offered.map((choice: Beginning): string => choice.path.id)).size, offered.length);
  assert.ok(offered.every((choice: Beginning): boolean => !choice.suits));
});

void test('holding a weapon marks the one path that is built around it', (): void => {
  for (const group of content.chart.weaponGroups) {
    const suited: readonly Beginning[] = beginnings(content, group.id).filter((choice: Beginning): boolean => choice.suits);
    assert.deepEqual(suited.map((choice: Beginning): string => choice.path.id), [group.path]);
  }
});

void test('every path really can be reached from every start, as the screen promises', (): void => {
  const links: ReadonlyMap<string, readonly string[]> = placeLinks(content);
  const [first] = startingPlaces(content);
  assert.ok(first !== undefined);
  const reached: Set<string> = new Set<string>([first]);
  const queue: string[] = [first];
  for (const at of queue) {
    for (const next of links.get(at) ?? []) {
      if (reached.has(next)) continue;
      reached.add(next);
      queue.push(next);
    }
  }
  for (const node of content.skillTree) assert.ok(reached.has(node.id), node.id);
});

void test('a wide window lays the cards around the eye without touching, and a phone lists them', (): void => {
  assert.equal(beginningLayout(1720, 960), 'ring');
  assert.equal(beginningLayout(390, 740), 'column');
  assert.equal(beginningLayout(844, 330), 'row');
  for (const [width, height] of [[1720, 960], [1280, 680], [1000, 660]] as const) {
    const spots: readonly BeginningSpot[] = Array.from({ length: 5 }, (_: unknown, index: number): BeginningSpot => beginningSpot(index, 5, width, height));
    for (const [index, spot] of spots.entries()) {
      assert.ok(spot.x - 158 >= 0 && spot.x + 158 <= width);
      for (const other of spots.slice(index + 1)) assert.ok(Math.abs(spot.x - other.x) >= 300 || Math.abs(spot.y - other.y) >= 118, `${width}x${height}`);
    }
  }
});

void test('on a phone the choice covers the spare rows of a tall header, and a ring of cards stays around the eye', (): void => {
  assert.deepEqual(beginningArea({ left: 0, top: 101, width: 390, height: 743 }, 43), { left: 0, top: 43, width: 390, height: 801 });
  assert.deepEqual(beginningArea({ left: 44, top: 72, width: 756, height: 318 }, 43), { left: 44, top: 43, width: 756, height: 347 });
  assert.deepEqual(beginningArea({ left: 0, top: 39, width: 700, height: 600 }, 41), { left: 0, top: 39, width: 700, height: 600 });
  assert.deepEqual(beginningArea({ left: 0, top: 72, width: 1000, height: 660 }, 41), { left: 0, top: 72, width: 1000, height: 660 });
});
