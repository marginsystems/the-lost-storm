import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { must } from '../test/support.ts';
import type { ClothPart } from './mage-cloth-shape.ts';
import { depthIn, STAND_IN, standIn } from './mage-figure-stand-in.ts';
import { belt, bodiceOf, bothSides, hemmed, hullOf, lined, onField, raised, sheet, skirtOf, slab, sleeveOf, spotOn, steps, type Bodice, type BodicePlan, type Cloth, type Grid, type Spot } from './mage-tailor.ts';
import type { Figure } from './mage-uniforms.ts';

const FIGURE: Figure = standIn();
const OPENS = { from: 1.1, by: 0.036 } as const;
const HOLLOW: number = 1.06;
const PLAN: BodicePlan = {
  waist: 1.004,
  pit: 1.165,
  lift: 0.0032,
  open: (height: number): number => (height <= OPENS.from ? 0 : (OPENS.by * (height - OPENS.from)) / (1.165 - OPENS.from)),
  neckline: [new Vector3(0.045, 1.215, 0.04), new Vector3(0.052, 1.252, 0.004), new Vector3(0.038, 1.26, -0.054), new Vector3(0, 1.25, -0.061)],
  armhole: [new Vector3(0.103, 1.213, 0.013), new Vector3(0.112, 1.252, -0.022), new Vector3(0.103, 1.213, -0.063)],
  columns: 12,
  down: 15,
  over: 26,
  core: new Vector3(0.6, 1.165, -0.018),
  reach: 0.17,
  passes: 6,
};
const TOP: Bodice = bodiceOf(FIGURE.torso, FIGURE.shoulders, PLAN);
const SKIRT: Cloth = skirtOf(FIGURE.torso, { top: 1.034, hem: 0.768, rows: 8, columns: 48, start: -180, room: (_: number, down: number): number => 0.002 + 0.04 * down });

function cell(grid: Grid, row: number, column: number): Vector3 {
  return must(must(grid[row], `row ${row}`)[column], `column ${column}`);
}

function places(part: ClothPart, key: 'positions' | 'normals'): readonly Vector3[] {
  return Array.from({ length: part[key].length / 3 }, (_: unknown, index: number): Vector3 => new Vector3().fromArray(part[key], index * 3));
}

function outward(at: Vector3): Vector3 {
  return new Vector3(at.x, 0, at.z - FIGURE.torso.plan.middle).normalize();
}

void test('the body is measured all the way round, and a hollow in it is bridged', (): void => {
  for (const angle of [0, 40, 90, 135, 180, 271]) assert.ok(Math.abs(depthIn(STAND_IN.chest, onField(FIGURE.torso, angle, 1.12, 0))) < 0.01, `${angle}`);
  for (const part of [STAND_IN.chest, STAND_IN.hips]) assert.ok(depthIn(part, onField(FIGURE.torso, 90, HOLLOW, 0)) < -0.02);
  assert.deepEqual(hullOf([[-1, -1], [1, -1], [0.2, -0.4], [1, 1], [0, 0.9], [-1, 1]]), [[-1, -1], [1, -1], [1, 1], [-1, 1]]);
});

void test('a top never lets the body through, closes behind and opens in front by as much as it is asked to', (): void => {
  const { grid, plan } = TOP;
  assert.equal(grid.length, plan.down * 2 + plan.over + 1);
  for (let row: number = 0; row + 1 < grid.length; row += 1) {
    for (let column: number = 0; column < plan.columns; column += 1) {
      const across = (line: number, share: number): Vector3 => cell(grid, line, column).clone().lerp(cell(grid, line, column + 1), share);
      for (const [u, v] of [[0, 0], [0.5, 0.5], [0.5, 0], [0, 0.5]] as const) {
        const at: Vector3 = across(row, u).lerp(across(row + 1, u), v);
        assert.ok(depthIn(STAND_IN.chest, at) < 0 && depthIn(STAND_IN.hips, at) < 0, `the body shows at ${at.toArray().join(', ')}`);
      }
    }
  }
  for (let row: number = plan.down + plan.over; row < grid.length; row += 1) assert.ok(cell(grid, row, 0).x === 0 && cell(grid, row, 0).z < 0);
  for (let row: number = 0; row <= plan.down; row += 1) assert.ok(Math.abs(cell(grid, row, 0).x - plan.open(cell(grid, row, 0).y)) < 0.0005, `row ${row}`);
});

void test('a sleeve starts on the armhole and stays off the arm', (): void => {
  const { from, to, radius } = STAND_IN.arm;
  const arm: Cloth = sleeveOf(TOP, FIGURE.arms, { from, to, length: 0.09, rows: 6, lift: 0.003, limit: 0.055, thin: 0.034, full: (along: number): number => 0.01 * along });
  const way: Vector3 = to.clone().sub(from).normalize();
  const { down, over, columns } = PLAN;
  for (let edge: number = 0; edge <= over; edge += 1) {
    assert.deepEqual(cell(arm.grid, 0, edge), cell(TOP.grid, down + edge, columns));
    for (const [row, room] of [[4, 0.0095], [6, 0.013]] as const) {
      const at: Vector3 = cell(arm.grid, row, edge).clone().sub(from);
      assert.ok(at.addScaledVector(way, -at.dot(way)).length() > radius + room - 0.0005, `the arm shows at ${row}, ${edge}`);
    }
  }
});

void test('a skirt only ever widens on its way down, meets itself behind and has its middle in front', (): void => {
  const columns: number = must(SKIRT.grid[0], 'waist').length - 1;
  const wide = (row: number, column: number): number => Math.hypot(cell(SKIRT.grid, row, column).x, cell(SKIRT.grid, row, column).z - FIGURE.torso.plan.middle);
  for (let column: number = 0; column <= columns; column += 1) for (let row: number = 1; row < SKIRT.grid.length; row += 1) assert.ok(wide(row, column) > wide(row - 1, column), `${row}, ${column}`);
  for (const line of SKIRT.grid) assert.deepEqual(line[0], line[columns]);
  assert.ok(cell(SKIRT.grid, 0, 0).z < 0 && cell(SKIRT.grid, 0, columns / 2).z > 0);
  assert.ok(Math.abs(cell(SKIRT.grid, 3, columns / 2).x) < 1e-9);
});

void test('a hem folds in under its edge', (): void => {
  const folded: Cloth = hemmed(SKIRT, 0.003);
  const last: number = SKIRT.grid.length - 1;
  assert.equal(folded.grid.length, SKIRT.grid.length + 2);
  for (let column: number = 0; column < 48; column += 1) {
    const edge: Vector3 = cell(SKIRT.grid, last, column);
    const inside: Vector3 = cell(folded.grid, last + 2, column);
    assert.ok(inside.clone().sub(edge).dot(outward(edge)) < -0.0025, `${column}`);
    assert.ok(inside.y > edge.y + 0.0015, `${column}`);
  }
});

void test('cloth faces away from the body, and a lined piece shows cloth on both of its sides', (): void => {
  const part: ClothPart = sheet('cloth', SKIRT, 5);
  const [at, normals] = [places(part, 'positions'), places(part, 'normals')];
  for (const [index, normal] of normals.entries()) assert.ok(normal.dot(outward(must(at[index], 'place'))) > 0.7);
  const both: ClothPart = lined(part);
  const turned: readonly Vector3[] = places(both, 'normals').slice(normals.length);
  assert.equal(both.indices.length, part.indices.length * 2);
  for (const [index, normal] of normals.entries()) assert.ok(must(turned[index], 'lining').dot(normal) < -0.999);
});

void test('the two halves of a top meet in one smooth seam down her back', (): void => {
  const whole: ClothPart = bothSides(sheet('cloth', TOP, 5));
  const normals: readonly Vector3[] = places(whole, 'normals');
  const seam: readonly number[] = places(whole, 'positions').flatMap((at: Vector3, index: number): readonly number[] => (Math.abs(at.x) < 1e-9 && at.z < -0.05 ? [index] : []));
  assert.ok(seam.length > PLAN.down);
  for (const index of seam) assert.ok(Math.abs(must(normals[index], 'normal').x) < 1e-6);
  const sides: readonly number[] = places(whole, 'positions').map((at: Vector3): number => at.x);
  assert.ok(Math.abs(Math.max(...sides) + Math.min(...sides)) < 1e-9);
});

function shareOf(index: number, count: number): number {
  return Math.min(1, Math.max(0, (index - 1) / (count - 3)));
}

void test('a patch lies on its cloth and is closed along its edge', (): void => {
  const patch: Cloth = slab(SKIRT, (u: number, v: number): { readonly row: number; readonly column: number } => ({ row: 1 + 2 * v, column: 20 + 8 * u }), { across: 2, along: 2, lift: 0.004 });
  const over = (row: number, column: number, at: Spot): number => cell(patch.grid, row, column).clone().sub(at.at).dot(at.normal);
  assert.ok(Math.abs(over(2, 2, spotOn(SKIRT, { row: 2, column: 24 })) - 0.004) < 1e-6);
  for (const [row, line] of patch.grid.entries()) for (const column of line.keys()) if (row === 0 || column === 0 || row === patch.grid.length - 1 || column === line.length - 1) {
    assert.ok(over(row, column, spotOn(SKIRT, { row: 1 + 2 * shareOf(row, patch.grid.length), column: 20 + 8 * shareOf(column, line.length) })) < 0.0005, `${row}, ${column}`);
  }
});

void test('a belt stands off the body and closes round it', (): void => {
  const band: Cloth = belt(FIGURE.torso, { high: 1.05, low: 1.01, lift: 0.006, columns: 36 });
  for (const line of band.grid) assert.ok(must(line[0], 'start').distanceTo(must(line[36], 'end')) < 1e-9);
  for (const share of steps(36)) {
    const skin: Vector3 = onField(FIGURE.torso, share * 360, 1.03, 0);
    assert.ok(Math.abs(cell(band.grid, 2, Math.round(share * 36)).distanceTo(skin) - 0.0069) < 1e-6);
  }
  const part: ClothPart = sheet('cloth', band, 5);
  const [at, normals] = [places(part, 'positions'), places(part, 'normals')];
  for (let index: number = 37 * 2; index < 37 * 3; index += 1) assert.ok(must(normals[index], 'normal').dot(outward(must(at[index], 'place'))) > 0.85);
  assert.ok(raised({ at: new Vector3(), normal: new Vector3(0, 0, 1) }, 0.01).z === 0.01);
});
