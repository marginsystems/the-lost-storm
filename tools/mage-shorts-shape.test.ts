import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CylinderGeometry, SphereGeometry, Vector3 } from 'three';
import { must } from '../test/support.ts';
import type { ClothPart, Soup } from './mage-cloth-shape.ts';
import { RUN } from './mage-leg-run.ts';
import { NET, outAt, type LegSide } from './mage-net-shape.ts';
import { HEM_OVER_NET, hemAt, shortsLeg } from './mage-shorts-shape.ts';

const LEG = { radius: 0.07, apart: 0.08, tall: 0.8, middle: 0.45 } as const;
const SWELL = { at: 0.79, tall: 0.1 } as const;
const SIDES: readonly LegSide[] = ['left', 'right'];
const ALONG: number = NET.columns + 1;

interface Spot {
  readonly height: number;
  readonly over: number;
}

function legs(): Soup {
  const corners: number[] = [];
  for (const side of [-1, 1]) corners.push(...new CylinderGeometry(LEG.radius, LEG.radius, LEG.tall, 96, 20, true).translate(side * LEG.apart, LEG.middle, 0).toNonIndexed().getAttribute('position').array);
  return { corners: Float64Array.from(corners) };
}

function middleOf(side: LegSide): number {
  return side === 'left' ? LEG.apart : -LEG.apart;
}

function ringsOf(part: ClothPart, side: LegSide): readonly (readonly Spot[])[] {
  const spots: readonly Spot[] = Array.from({ length: part.positions.length / 3 }, (_: unknown, index: number): Spot => {
    const at: Vector3 = new Vector3().fromArray(part.positions, index * 3);
    return { height: at.y, over: Math.hypot(at.x - middleOf(side), at.z) - LEG.radius };
  });
  return Array.from({ length: spots.length / ALONG }, (_: unknown, ring: number): readonly Spot[] => spots.slice(ring * ALONG, (ring + 1) * ALONG));
}

void test('the shorts reach down past the top of the fishnets all the way round the leg', (): void => {
  for (const side of SIDES) {
    const rings = ringsOf(shortsLeg(legs(), { side, material: 'satin' }), side);
    for (let column: number = 0; column < NET.columns; column += 1) {
      const hem: number = hemAt(side, outAt(side, column));
      assert.ok(hem <= NET.top - 0.009, `${side} ${column}: the hem is at ${hem}`);
      assert.ok(Math.abs(Math.min(...rings.map((ring: readonly Spot[]): number => must(ring[column], 'column').height)) - hem) < 1e-6);
    }
  }
});

void test('the legs of the shorts start just under the seat and lie over the net where they cover it', (): void => {
  for (const side of SIDES) {
    const rings = ringsOf(shortsLeg(legs(), { side, material: 'satin' }), side);
    for (const { height, over } of must(rings[0], 'first ring')) assert.ok(height > NET.top && over > -0.0015 && over < 0, `${over} over the leg at ${height}`);
    for (const ring of rings.slice(0, -1)) for (const { height, over } of ring) if (height < NET.top) assert.ok(over > NET.lift + 0.0003, `${side}: ${over} over the leg at ${height}`);
    for (const { over } of must(rings.at(-1), 'lip')) assert.ok(over > 0 && over < NET.lift, `the hem is open from below by ${over}`);
  }
});

void test('the net keeps every corner under the hem, and has as many sides as the shorts over it', (): void => {
  assert.equal(NET.columns, RUN.sides);
  assert.ok(HEM_OVER_NET.high > NET.top);
  for (const side of SIDES) for (let column: number = 0; column < NET.columns; column += 1) assert.ok(HEM_OVER_NET.low < hemAt(side, outAt(side, column)) - RUN.step / 2);
});

void test('on a thigh that swells the shorts stay over the net between their rings too', (): void => {
  const { at, tall } = SWELL;
  const widthAt = (height: number): number => LEG.radius * Math.sqrt(1 - ((height - at) / tall) ** 2);
  const corners: readonly number[] = [-1, 1].flatMap((side: number): readonly number[] => Array.from(new SphereGeometry(1, 96, 160).scale(LEG.radius, tall, LEG.radius).translate(side * LEG.apart, at, 0).toNonIndexed().getAttribute('position').array));
  const part: ClothPart = shortsLeg({ corners: Float64Array.from(corners) }, { side: 'left', material: 'satin' });
  const cornerAt = (ring: number, column: number): Vector3 => new Vector3().fromArray(part.positions, (ring * ALONG + column) * 3);
  const rings: number = part.positions.length / 3 / ALONG;
  for (let ring: number = 0; ring < rings - 2; ring += 1) {
    for (let column: number = 0; column < NET.columns; column += 1) {
      for (const share of [0.25, 0.5, 0.75]) {
        const spot: Vector3 = cornerAt(ring, column).lerp(cornerAt(ring + 1, column), share);
        const over: number = Math.hypot(spot.x - LEG.apart, spot.z) - widthAt(spot.y);
        if (spot.y < NET.top) assert.ok(over > NET.lift + 0.0003, `${over} over the leg at ${spot.y}`);
      }
    }
  }
});

void test('the shorts face outwards and close round the leg', (): void => {
  for (const side of SIDES) {
    const part: ClothPart = shortsLeg(legs(), { side, material: 'satin' });
    const middle: number = middleOf(side);
    const corner = (slot: number): Vector3 => new Vector3().fromArray(part.positions, must(part.indices[slot], 'index') * 3);
    const outside: number = NET.columns * 6 * 3;
    for (let slot: number = 0; slot < outside; slot += 3) {
      const [a, b, c] = [corner(slot), corner(slot + 1), corner(slot + 2)];
      const facing: Vector3 = b.clone().sub(a).cross(c.clone().sub(a));
      assert.ok(facing.x * (a.x - middle) + facing.z * a.z > 0, `the ${side} leg is inside out`);
    }
    for (let ring: number = 0; ring < part.positions.length / 3; ring += ALONG) assert.deepEqual(part.positions.slice(ring * 3, ring * 3 + 3), part.positions.slice((ring + NET.columns) * 3, (ring + NET.columns) * 3 + 3));
  }
});
