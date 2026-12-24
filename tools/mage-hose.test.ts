import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import type { ClothPart } from './mage-cloth-shape.ts';
import { STAND_IN, standInLegs } from './mage-figure-stand-in.ts';
import { footPoint, turnAt } from './mage-foot.ts';
import { footInHeels, insideHeels } from './mage-heel-styles.ts';
import { UNDER_SHOE } from './mage-heels.ts';
import { HOSE, hoseLeg } from './mage-hose.ts';
import { RUN } from './mage-leg-run.ts';
import type { LegSide } from './mage-net-shape.ts';
import { UNIFORM } from './mage-uniforms.ts';

const SHOE = { last: footInHeels(UNDER_SHOE), end: insideHeels } as const;
const SIDES: readonly LegSide[] = ['left', 'right'];

function hose(side: LegSide): readonly Vector3[] {
  const part: ClothPart = hoseLeg(standInLegs(), side, SHOE, 'hose');
  return Array.from({ length: part.positions.length / 3 }, (_: unknown, index: number): Vector3 => new Vector3().fromArray(part.positions, index * 3));
}

void test('a stocking lies close around the leg from its band to the ankle', (): void => {
  for (const side of SIDES) {
    const middle: number = side === 'left' ? STAND_IN.leg.from.x : -STAND_IN.leg.from.x;
    for (const point of hose(side).filter(({ y }: Vector3): boolean => y > RUN.slim.high)) {
      const over: number = Math.hypot(point.x - middle, point.z) - STAND_IN.leg.radius;
      assert.ok(over > HOSE.close * 0.9 && over < 0.012, `${side}: ${over} over the leg at ${point.y}`);
    }
  }
});

void test('a stocking has a foot that ends inside the shoe, all the way round', (): void => {
  const at: readonly Vector3[] = hose('left');
  for (let column: number = 0; column < RUN.sides; column += 1) {
    const turn: number = turnAt(column, RUN.sides);
    const end: Vector3 = footPoint(SHOE.last, SHOE.end(turn), turn);
    assert.ok(Math.min(...at.map((point: Vector3): number => point.distanceTo(end))) < 1e-5, `${turn}`);
  }
});

void test('a stocking ends in lace, below the hem of the shortest uniform', (): void => {
  for (const side of SIDES) {
    const top: number = Math.max(...hose(side).map((point: Vector3): number => point.y));
    assert.ok(top > HOSE.top + 0.008 && top < UNIFORM.hem, `${top}`);
  }
});
