import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from './content.ts';
import { leanProblems } from './lean-rules.ts';
import { dropLean } from './parse-items.ts';
import type { Content, DropLean } from './types.ts';

const RAW = { id: 'road', name: 'Road', zones: ['under_hall'], share: 2, weapons: ['blade'], slots: [], families: [], legendary: 1 } as const;
const ROAD = { from: 14, below: 20, floor: 'rare', share: 2 } as const;

function withRoad(road: unknown): DropLean {
  return dropLean({ ...RAW, road }, 'lean');
}

void test('a lean may favour a rarity between two levels, and one without the field favours none', (): void => {
  assert.deepEqual(withRoad(ROAD).road, ROAD);
  assert.equal(dropLean(RAW, 'lean').road, null);
});

void test('a road lean that ends before it starts, lowers a share or has a broken level is refused', (): void => {
  assert.throws((): DropLean => withRoad({ ...ROAD, below: 14 }), /below/);
  assert.throws((): DropLean => withRoad({ ...ROAD, from: 14.5 }), /from/);
  assert.throws((): DropLean => withRoad({ ...ROAD, share: 0.5 }), /share/);
});

void test('a road lean that names an unknown rarity is reported', (): void => {
  const content: Content = loadContent();
  const first: DropLean = must(content.leans[0], 'a lean');
  const broken: Content = { ...content, leans: [{ ...first, road: { ...ROAD, floor: 'mythic' } }, ...content.leans.slice(1)] };
  assert.ok(leanProblems(broken).some((problem: string): boolean => problem.includes('unknown rarity mythic')));
});
