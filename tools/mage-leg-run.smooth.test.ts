import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CylinderGeometry, Vector3 } from 'three';
import { must } from '../test/support.ts';
import type { ClothPart, Soup } from './mage-cloth-shape.ts';
import { STAND_IN, standInLegs } from './mage-figure-stand-in.ts';
import { turnAt } from './mage-foot.ts';
import { footInHeels, insideHeels } from './mage-heel-styles.ts';
import { UNDER_SHOE } from './mage-heels.ts';
import { bareLeg, legOn, legPoint, RUN, type BareLeg } from './mage-leg-run.ts';

const SHOE = { last: footInHeels(UNDER_SHOE), end: insideHeels } as const;
const ACROSS: number = RUN.sides + 1;
const { x: MIDDLE } = STAND_IN.leg.from;
const { radius: RADIUS } = STAND_IN.leg;
const LEAN = { down: 20 } as const;
const SHAKY = { rings: 100, aside: 0.0008 } as const;
const CALF = { low: 0.3, high: 0.41 } as const;

function columnAt(turn: number): number {
  const away = (column: number): number => Math.abs(((turnAt(column, RUN.sides) - turn + 540) % 360) - 180);
  return Array.from({ length: RUN.sides }, (_: unknown, column: number): number => column).reduce((best: number, column: number): number => (away(column) < away(best) ? column : best));
}

function leaning(at: Vector3, degrees: number): Vector3 {
  const out: Vector3 = new Vector3(at.x - Math.sign(at.x) * MIDDLE, 0, at.z).normalize();
  return out.setY(Math.tan((degrees * Math.PI) / 180)).normalize();
}

function tiltsAt(part: ClothPart, column: number): readonly (readonly [number, number])[] {
  return Array.from({ length: part.normals.length / 3 / ACROSS }, (_: unknown, row: number): readonly [number, number] => {
    const at: number = (row * ACROSS + column) * 3;
    return [must(part.positions[at + 1], 'height'), (Math.asin(must(part.normals[at + 1], 'tilt')) * 180) / Math.PI];
  });
}

void test('the light turns slowly up and down the back of the knee, and the top row keeps the light of the thigh', (): void => {
  const thigh = (at: Vector3): Vector3 => leaning(at, -LEAN.down);
  const part: ClothPart = bareLeg(standInLegs(), 'left', SHOE, 'skin', thigh);
  const steepest = (turn: number): number => {
    const tilts = tiltsAt(part, columnAt(turn)).filter(([height]: readonly [number, number]): boolean => height > RUN.calm.low);
    assert.ok(Math.abs(must(tilts[0], 'top')[1] + LEAN.down) < 0.01, `${must(tilts[0], 'top')[1]} at the top`);
    return Math.max(...tilts.slice(1).map(([, tilt]: readonly [number, number], row: number): number => Math.abs(tilt - must(tilts[row], 'above')[1])));
  };
  assert.ok(steepest(180) < LEAN.down * 0.28, `${steepest(180)} degrees in one row at the back`);
  assert.ok(steepest(0) > steepest(180) + 1, `${steepest(0)} degrees in one row at the front`);
});

function shaky(): Soup {
  const { leg } = STAND_IN;
  const corners: number[] = [];
  for (const side of [-1, 1]) {
    const tall: number = leg.to.y - leg.from.y;
    const rings = new CylinderGeometry(RADIUS, RADIUS, tall, 48, SHAKY.rings, true).translate(0, leg.from.y + tall / 2, 0).toNonIndexed().getAttribute('position');
    for (let index: number = 0; index < rings.count; index += 1) {
      const ring: number = Math.round(((rings.getY(index) - leg.from.y) / tall) * SHAKY.rings);
      corners.push(side * (MIDDLE + rings.getX(index) + (ring % 4 < 2 ? SHAKY.aside : -SHAKY.aside)), rings.getY(index), rings.getZ(index));
    }
  }
  return { corners: Float64Array.from(corners) };
}

void test('the outline of the calf stays smooth on a leg whose rows are a little out of line', (): void => {
  const leg: BareLeg = legOn({ shin: shaky(), thigh: standInLegs().thigh }, 'left');
  for (const turn of [0, 90, 180, -90]) {
    const line: readonly Vector3[] = Array.from({ length: Math.floor((CALF.high - CALF.low) / RUN.step) }, (_: unknown, row: number): Vector3 => legPoint(leg, turn, CALF.low + row * RUN.step, { ...SHOE, lift: 0 }));
    for (const [index, at] of line.slice(1, -1).entries()) {
      const middle: Vector3 = must(line[index], 'under').clone().lerp(must(line[index + 2], 'over'), 0.5);
      assert.ok(at.distanceTo(middle) < SHAKY.aside / 2, `${at.distanceTo(middle)} out of line at ${at.y}, ${turn}`);
    }
  }
});
