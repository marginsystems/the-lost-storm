import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { NearTest } from './zone-gaps.ts';
import { cellsNear, distanceField } from './zone-gaps.ts';

const FIELDS = { shapes: [[17, 11], [1, 9], [9, 1], [23, 19]], spread: [1, 9, 40, 200], radii: [0, 0.3, 1, 1.41, 3.6, 7.2, 40], seed: 7 } as const;

void test('the cells near a seed are those the exact distance field puts within the radius, up to it or short of it', (): void => {
  let state: number = FIELDS.seed;
  let mixed: number = 0;
  for (const [columns, rows] of FIELDS.shapes) {
    for (const spread of FIELDS.spread) {
      const seeds: Uint8Array = new Uint8Array(columns * rows);
      for (let index: number = 0; index < seeds.length; index += 1) {
        state = (state * 1103515245 + 12345) % 2 ** 31;
        seeds[index] = Math.floor(state / 1024) % spread === 0 ? 1 : 0;
      }
      const gaps: Float64Array = distanceField(seeds, columns, rows);
      for (const radius of FIELDS.radii) {
        const tests: readonly NearTest[] = [(squared: number): boolean => Math.sqrt(squared) < radius, (squared: number): boolean => Math.sqrt(squared) <= radius];
        for (const near of tests) {
          const cells: number[] = [...cellsNear(seeds, columns, near)];
          assert.deepEqual(cells, Array.from(gaps, (gap: number): number => (near(Math.round(gap * gap)) ? 1 : 0)), `${columns} by ${rows}, one in ${spread}, radius ${radius}`);
          if (new Set<number>(cells).size === 2) mixed += 1;
        }
      }
    }
  }
  assert.ok(mixed > 0);
  assert.ok(cellsNear(new Uint8Array(20), 5, (squared: number): boolean => squared <= 4).every((cell: number): boolean => cell === 0));
});
