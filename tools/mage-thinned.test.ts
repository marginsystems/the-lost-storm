import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MeshoptSimplifier } from 'meshoptimizer';
import { must } from '../test/support.ts';
import { compacted, THIN, thinned, type Stretch } from './mage-thinned.ts';
import type { Skinned } from './mage-worn-parts.ts';

const SHEET = { rows: 60, columns: 12, low: 0.2, step: 0.01, wide: 0.08 } as const;

function sheetOf(pull: (height: number) => number): Skinned {
  const { rows, columns, low, step, wide } = SHEET;
  const part: Skinned = { material: 'hose', positions: [], normals: [], uvs: [], indices: [], joints: [], weights: [] };
  for (let row: number = 0; row <= rows; row += 1) {
    for (let column: number = 0; column <= columns; column += 1) {
      const height: number = low + row * step;
      const share: number = pull(height);
      part.positions.push((column / columns) * wide, height, 0);
      part.normals.push(0, 0, 1);
      part.uvs.push(column / columns, row / rows);
      part.joints.push(3, 7, 0, 0);
      part.weights.push(share, 1 - share, 0, 0);
    }
  }
  const across: number = columns + 1;
  for (let row: number = 0; row < rows; row += 1) for (let column: number = 0; column < columns; column += 1) part.indices.push(row * across + column, row * across + column + 1, (row + 1) * across + column, row * across + column + 1, (row + 1) * across + column + 1, (row + 1) * across + column);
  return part;
}

function heightsOf(part: Skinned): readonly number[] {
  return part.positions.filter((_: number, index: number): boolean => index % 3 === 1);
}

function between(heights: readonly number[], low: number, high: number): number {
  return heights.filter((height: number): boolean => height > low && height < high).length;
}

function cornersOf({ positions, uvs, joints, weights }: Skinned): readonly string[] {
  return Array.from({ length: positions.length / 3 }, (_: unknown, corner: number): string => [...positions.slice(corner * 3, corner * 3 + 3), ...uvs.slice(corner * 2, corner * 2 + 2), ...joints.slice(corner * 4, corner * 4 + 4), ...weights.slice(corner * 4, corner * 4 + 4)].join());
}

void test('flat cloth is thinned out, but the knee keeps every corner it has, so it bends like the layers under it', async (): Promise<void> => {
  await MeshoptSimplifier.ready;
  const part: Skinned = sheetOf((): number => 1);
  const thin: Skinned = thinned(part);
  assert.ok(thin.indices.length < part.indices.length * 0.6, `${thin.indices.length} of ${part.indices.length}`);
  const { low, high } = THIN.bends;
  assert.equal(between(heightsOf(thin), low, high), between(heightsOf(part), low, high));
  assert.ok(between(heightsOf(thin), 0.2, low) < between(heightsOf(part), 0.2, low) * 0.4);
});

void test('a stretch that has to fit another layer exactly keeps every corner too', async (): Promise<void> => {
  await MeshoptSimplifier.ready;
  const part: Skinned = sheetOf((): number => 1);
  const edge: Stretch = { low: 0.25, high: 0.3 };
  const [plain, held]: readonly Skinned[] = [thinned(part), thinned(part, { keeps: [edge] })];
  assert.equal(between(heightsOf(must(held, 'held')), edge.low, edge.high), between(heightsOf(part), edge.low, edge.high));
  assert.ok(between(heightsOf(must(plain, 'plain')), edge.low, edge.high) < between(heightsOf(part), edge.low, edge.high));
  assert.ok(must(held, 'held').indices.length < part.indices.length);
});

void test('a corner that is kept is one of the old ones, with its own hold and its own place on the cloth', async (): Promise<void> => {
  await MeshoptSimplifier.ready;
  const part: Skinned = sheetOf((height: number): number => 0.5 + 0.5 * Math.sin((height - 0.2) * 60));
  const thin: Skinned = thinned(part);
  const known: ReadonlySet<string> = new Set<string>(cornersOf(part));
  for (const corner of cornersOf(thin)) assert.ok(known.has(corner), corner);
  const still: Skinned = thinned(sheetOf((): number => 1));
  assert.ok(between(heightsOf(thin), 0.63, 0.73) > between(heightsOf(still), 0.63, 0.73), 'cloth whose hold swings should keep more corners than cloth with one steady hold');
});

void test('a printed cloth keeps its pattern in place, at the price of a few more corners', async (): Promise<void> => {
  await MeshoptSimplifier.ready;
  const bent: Skinned = sheetOf((): number => 1);
  for (let index: number = 0; index < bent.uvs.length; index += 2) bent.uvs[index] = must(bent.uvs[index], 'u') + 0.3 * Math.sin(must(bent.uvs[index + 1], 'v') * 12);
  assert.ok(thinned(bent, { printed: true }).indices.length > thinned(bent).indices.length);
});

void test('corners no triangle uses are dropped and the rest are counted again from zero', (): void => {
  const part: Skinned = sheetOf((): number => 1);
  const small: Skinned = compacted(part, [20, 21, 33, 20]);
  assert.deepEqual(small.indices, [0, 1, 2, 0]);
  assert.deepEqual(small.positions, [20, 21, 33].flatMap((corner: number): readonly number[] => part.positions.slice(corner * 3, corner * 3 + 3)));
  assert.equal(small.weights.length, 3 * THIN.influences);
});
