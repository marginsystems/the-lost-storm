import assert from 'node:assert/strict';
import { test } from 'node:test';
import { outlineOf, OUTLINE, patchesIn } from './outline.ts';
import type { CellRect, OutlineGrid, OutlineLines } from './outline.ts';

const COLUMNS: number = 40;
const ROWS: number = 24;
const WHOLE: CellRect = { column: 0, row: 0, columns: COLUMNS, rows: ROWS };

function gridOf(solid: (column: number, row: number) => boolean, lit: (column: number, row: number) => number): OutlineGrid {
  return { columns: COLUMNS, rows: ROWS, cellSize: 0.5, solid, light: lit };
}

function everywhere(column: number, row: number): number {
  return column >= 0 && row >= 0 && column < COLUMNS && row < ROWS ? 1 : 0;
}

function segments(lines: readonly number[]): number {
  return lines.length / 4;
}

void test('a straight wall becomes one straight line on the seam between wall and floor', (): void => {
  const lines: OutlineLines = outlineOf(gridOf((column: number): boolean => column < 10, everywhere), WHOLE);
  assert.ok(segments(lines.clear) > ROWS / 2);
  assert.equal(lines.faint.length, 0);
  for (let at: number = 0; at < lines.clear.length; at += 2) assert.equal(lines.clear[at], 5);
});

void test('a wide block is closed all the way round and a lone cell leaves no speck', (): void => {
  const block: OutlineLines = outlineOf(gridOf((column: number, row: number): boolean => column >= 10 && column < 16 && row >= 8 && row < 13, everywhere), WHOLE);
  const ends: Map<string, number> = new Map<string, number>();
  for (let at: number = 0; at < block.clear.length; at += 2) {
    const end: string = `${(block.clear[at] ?? 0).toFixed(4)},${(block.clear[at + 1] ?? 0).toFixed(4)}`;
    ends.set(end, (ends.get(end) ?? 0) + 1);
  }
  assert.ok(ends.size > 8);
  for (const [end, count] of ends) assert.equal(count, 2, end);
  const speck: OutlineLines = outlineOf(gridOf((column: number, row: number): boolean => column === 12 && row === 12, everywhere), WHOLE);
  assert.equal(speck.clear.length, 0);
});

function light(column: number, row: number): number {
  if (row < 0 || row >= ROWS || column < 0 || column >= COLUMNS || row > 12) return 0;
  return row > 10 ? 0.5 : 1;
}

void test('nothing is drawn where the hero has not been, and the edge of what is known is faint', (): void => {
  const lines: OutlineLines = outlineOf(gridOf((column: number): boolean => column < 10, light), WHOLE);
  assert.ok(lines.clear.length > 0 && lines.faint.length > 0);
  for (const list of [lines.clear, lines.faint]) for (let at: number = 1; at < list.length; at += 2) assert.ok((list[at] ?? 0) <= 6.5);
});

void test('drawing patch by patch gives the same lines as drawing the whole map at once', (): void => {
  const grid: OutlineGrid = gridOf((column: number, row: number): boolean => (column * 7 + row * 5) % 23 < 9, everywhere);
  const patches: readonly CellRect[] = patchesIn(WHOLE, COLUMNS, ROWS);
  assert.equal(patches.length, Math.ceil(COLUMNS / OUTLINE.patchCells) * Math.ceil(ROWS / OUTLINE.patchCells));
  const pieces: number = patches.reduce((sum: number, patch: CellRect): number => sum + segments(outlineOf(grid, patch).clear), 0);
  assert.equal(pieces, segments(outlineOf(grid, WHOLE).clear));
});

void test('a step into new ground redraws the patches it touches, neighbours included', (): void => {
  const near: readonly CellRect[] = patchesIn({ column: 32, row: 4, columns: 3, rows: 3 }, 320, 320);
  assert.deepEqual(near.map((patch: CellRect): number => patch.column), [0, 32]);
  assert.equal(patchesIn({ column: 40, row: 40, columns: 3, rows: 3 }, 320, 320).length, 1);
});
