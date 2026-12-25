import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Vector3 } from 'three';
import { must } from '../test/support.ts';
import { standIn } from './mage-figure-stand-in.ts';
import type { Cloth, SkirtPlan } from './mage-tailor.ts';
import { tailoredSkirt, waistLining } from './mage-uniform-trim.ts';

const PLAN: SkirtPlan = { top: 1.034, hem: 0.768, rows: 11, columns: 72, start: -180, room: (_: number, t: number): number => 0.002 + t * 0.018 };
const HEM = { sides: 0.015, front: 0.012, bias: 0.017 } as const;

void test('the wrap lifts on one thigh, closes behind and leaves the waistband level', (): void => {
  const skirt: Cloth = tailoredSkirt(standIn().torso, PLAN, HEM);
  const height = (row: number, column: number): number => must(skirt.grid[row]?.[column], 'point').y;
  for (const [row, points] of skirt.grid.entries()) {
    assert.deepEqual(points[0], points[PLAN.columns]);
    if (row === 0) assert.ok(points.every((point: Vector3): boolean => point.y === PLAN.top));
    else for (const [column, point] of points.entries()) assert.ok(point.y < height(row - 1, column));
  }
  assert.ok(Math.abs(height(PLAN.rows, 0) - PLAN.hem) < 1e-6);
  assert.ok(Math.abs(height(PLAN.rows, PLAN.columns / 2) - PLAN.hem - HEM.front) < 1e-6);
  assert.ok(Math.abs(height(PLAN.rows, PLAN.columns * 0.75) - height(PLAN.rows, PLAN.columns * 0.25) - 2 * HEM.bias) < 1e-6);
});

void test('the closed lining bridges the shorts and bodice inside the skirt', (): void => {
  const lining: Cloth = waistLining(standIn().torso);
  assert.ok(must(lining.grid[0]?.[0], 'waist').y > 1.004);
  assert.ok(must(lining.grid.at(-1)?.[0], 'hip').y < 0.9);
  for (const row of lining.grid) {
    assert.deepEqual(row[0], row.at(-1));
    for (const point of row) assert.ok(point.lengthSq() > point.y ** 2);
  }
});
