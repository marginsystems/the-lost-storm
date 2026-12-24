import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPointedCells } from './pointed-cells.ts';
import type { PointedCells } from './pointed-cells.ts';
import { createPointedItems } from './pointed-items.ts';
import type { PointedItems } from './pointed-items.ts';

interface Rig {
  readonly pointed: PointedItems;
  readonly guide: PointedCells;
  readonly lit: Set<number>;
  readonly said: string[];
  readonly panel: { open: boolean };
}

function rig(uids: readonly (number | null)[]): Rig {
  const pointed: PointedItems = createPointedItems();
  const lit: Set<number> = new Set<number>();
  const said: string[] = [];
  const panel: { open: boolean } = { open: false };
  const guide: PointedCells = createPointedCells({
    pointed,
    uids: (): readonly (number | null)[] => uids,
    open: (): boolean => panel.open,
    light: (index: number, on: boolean): void => void (on ? lit.add(index) : lit.delete(index)),
    uncover: (index: number): void => void said.push(`uncover ${String(index)}`),
    bring: (index: number, already: boolean): void => void said.push(`bring ${String(index)}${already ? ' smoothly' : ''}`),
    greet: (index: number): void => void said.push(`greet ${String(index)}`),
  });
  return { pointed, guide, lit, said, panel };
}

void test('of two copies of one item only the cell of the one that was clicked is lit, uncovered and brought into view', (): void => {
  const { pointed, guide, lit, said, panel } = rig([null, 11, 12, 13]);
  pointed.point([11, 13]);
  pointed.find(12, false);
  guide.frame();
  assert.deepEqual(said, []);
  panel.open = true;
  guide.frame();
  guide.frame();
  assert.deepEqual([...lit], [2]);
  assert.deepEqual(said, ['uncover 2', 'bring 2', 'greet 2']);
});

void test('a click lights its one cell at once in a place that is open and has nothing new to draw', (): void => {
  const bag: Rig = rig([11, 12]);
  bag.panel.open = true;
  bag.guide.frame();
  bag.pointed.point([11, 12]);
  bag.pointed.find(12, false);
  assert.deepEqual([...bag.lit], [1]);
  assert.deepEqual(bag.said, ['uncover 1', 'bring 1 smoothly', 'greet 1']);
  bag.pointed.find(11, false);
  assert.deepEqual([...bag.lit], [0]);
});

void test('in a place that is already open the cell is scrolled to smoothly, and again on every click', (): void => {
  const { pointed, guide, said, panel } = rig([11, 12]);
  panel.open = true;
  guide.frame();
  for (const uid of [12, 11, 11]) {
    pointed.find(uid, false);
    guide.frame();
  }
  assert.deepEqual(said.filter((line: string): boolean => line.startsWith('bring')), ['bring 1 smoothly', 'bring 0 smoothly', 'bring 0 smoothly']);
});

void test('without a click the first item he said to wear is brought into view once per opening', (): void => {
  const { pointed, guide, lit, said, panel } = rig([10, 11, 12]);
  pointed.point([11, 12]);
  panel.open = true;
  guide.frame();
  guide.frame();
  assert.deepEqual([...lit], [1, 2]);
  assert.deepEqual(said, ['bring 1']);
});

void test('closing the place that shows the item lets it go, and closing another does not', (): void => {
  const bag: Rig = rig([11]);
  bag.pointed.find(12, false);
  bag.pointed.reach(12);
  bag.guide.closed();
  assert.equal(bag.pointed.has(12), true);
  bag.pointed.find(11, false);
  bag.panel.open = true;
  bag.guide.frame();
  bag.guide.closed();
  assert.equal(bag.pointed.found(), null);
  assert.equal(bag.lit.size, 0);
});
