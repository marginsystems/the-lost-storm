import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { must } from '../test/support.ts';
import { BARE_TOES, bareFoot, paintedNails, TOES } from './mage-bare-foot.ts';
import type { ClothPart } from './mage-cloth-shape.ts';
import { standInLegs } from './mage-figure-stand-in.ts';
import { footPoint, lastOf, middleOf } from './mage-foot.ts';
import { bareLeg } from './mage-leg-run.ts';

const UP: Vector3 = new Vector3(0, 1, 0);

function pointsOf({ positions }: Pick<ClothPart, 'positions'>, from: number = 0, to: number = positions.length / 3): readonly Vector3[] {
  return Array.from({ length: to - from }, (_: unknown, index: number): Vector3 => new Vector3().fromArray(positions, (from + index) * 3));
}

function split(part: ClothPart, each: number): readonly (readonly Vector3[])[] {
  const first: number = part.positions.length / 3 - each * TOES.each.length;
  return TOES.each.map((_: unknown, toe: number): readonly Vector3[] => pointsOf(part, first + toe * each, first + (toe + 1) * each));
}

const FOOT: ClothPart = bareFoot(standInLegs(), 'left', 'skin', (): Vector3 => UP);
const OTHER: ClothPart = bareFoot(standInLegs(), 'right', 'skin', (): Vector3 => UP);
const EACH: number = (TOES.rows + 1) * (TOES.columns + 1);
const TOE: readonly (readonly Vector3[])[] = split(FOOT, EACH);

function most(points: readonly Vector3[], axis: 'x' | 'y' | 'z'): number {
  return Math.max(...points.map((at: Vector3): number => at[axis]));
}

function least(points: readonly Vector3[], axis: 'x' | 'y' | 'z'): number {
  return Math.min(...points.map((at: Vector3): number => at[axis]));
}

void test('her bare foot is her leg with five toes on it, the same on both sides', (): void => {
  const leg: ClothPart = bareLeg(standInLegs(), 'left', { last: lastOf(BARE_TOES), end: (): number => 20 }, 'skin', (): Vector3 => UP);
  assert.equal(FOOT.positions.length, leg.positions.length + EACH * 3 * 5);
  assert.equal(OTHER.positions.length, FOOT.positions.length);
  for (let index: number = 0; index < FOOT.positions.length; index += 3) {
    assert.ok(Math.abs(must(FOOT.positions[index], 'x') + must(OTHER.positions[index], 'x')) < 1e-6);
    assert.ok(Math.abs(must(FOOT.positions[index + 1], 'y') - must(OTHER.positions[index + 1], 'y')) < 1e-6);
  }
});

void test('her toes get shorter and thinner from the big one to the little one and stand side by side on the floor', (): void => {
  for (const [index, toe] of TOE.entries()) {
    assert.ok(least(toe, 'y') > 0.004 && least(toe, 'y') < 0.0085, `toe ${index} ends at ${least(toe, 'y')}`);
    if (index === 0) continue;
    const before: readonly Vector3[] = must(TOE[index - 1], 'toe');
    const inner: number = most(before, 'x') - least(toe, 'x');
    assert.ok(most(toe, 'x') > most(before, 'x') + 0.003, `toe ${index} hides behind the one before`);
    assert.ok(inner > -0.0015 && inner < 0.007, `toe ${index} is ${inner} into the one before`);
    if (index > 1) assert.ok(most(toe, 'z') < most(before, 'z') - 0.002, `toe ${index} is as long as the one before`);
  }
});

void test('a toe grows out of the foot instead of starting in the open', (): void => {
  const last = lastOf(BARE_TOES);
  for (const toe of TOE) {
    const root: readonly Vector3[] = toe.slice(0, TOES.columns + 1);
    const middle: Vector3 = root.reduce((sum: Vector3, at: Vector3): Vector3 => sum.add(at), new Vector3()).divideScalar(root.length);
    const along: number = must(Array.from({ length: 81 }, (_: unknown, step: number): number => 8 + step * 0.1).toSorted((first: number, second: number): number => Math.abs(footPoint(last, first, 0).z - middle.z) - Math.abs(footPoint(last, second, 0).z - middle.z))[0], 'section');
    assert.ok(middle.y < footPoint(last, along, 0).y, `a toe starts at ${middle.y}`);
    assert.ok(Math.abs(middle.x - middleOf(middle.z)) < 0.022);
  }
});

void test('there is a nail on each toe, on top of it, near its tip and no wider than the toe', (): void => {
  const nails: ClothPart = paintedNails('nail');
  assert.equal(nails.material, 'nail');
  const each: number = (TOES.nail.rows + 1) * (TOES.nail.columns + 1);
  for (const [index, nail] of split(nails, each).entries()) {
    const toe: readonly Vector3[] = must(TOE[index], 'toe');
    const front: readonly Vector3[] = toe.filter((at: Vector3): boolean => at.z > least(nail, 'z'));
    assert.ok(most(nail, 'z') < most(toe, 'z') + 0.001 && least(nail, 'z') > most(toe, 'z') - 0.018, `nail ${index}`);
    assert.ok(least(nail, 'x') > least(front, 'x') - 0.0003 && most(nail, 'x') < most(front, 'x') + 0.0003, `nail ${index}`);
    assert.ok(least(nail, 'y') > (least(toe, 'y') + most(front, 'y')) / 2 - 0.001, `nail ${index} hangs down to ${least(nail, 'y')}`);
    assert.ok(most(nail, 'y') > most(front, 'y') - 0.0015 && most(nail, 'y') < most(front, 'y') + 0.0012, `nail ${index}`);
  }
});
