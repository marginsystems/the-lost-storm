import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CylinderGeometry, Vector3 } from 'three';
import { must } from '../test/support.ts';
import type { Soup } from './mage-cloth-shape.ts';
import { legCentre, legOnly, NET, netPixels, onLeg, outAt, strandDistance, strandShare } from './mage-net-shape.ts';

const LEG = { radius: 0.08, apart: 0.11, tall: 0.8, middle: 0.5 } as const;

function legs(radius: number = LEG.radius, tall: number = LEG.tall, middle: number = LEG.middle): Soup {
  const corners: number[] = [];
  for (const side of [-1, 1]) {
    const pipe = new CylinderGeometry(radius, radius, tall, 64, 20, true).translate(side * LEG.apart, middle, 0).toNonIndexed();
    corners.push(...pipe.getAttribute('position').array);
  }
  return { corners: Float64Array.from(corners) };
}

function frontOf({ corners }: Soup): Soup {
  const kept: number[] = [];
  for (let at: number = 0; at < corners.length; at += 9) {
    const face: readonly number[] = [...corners.subarray(at, at + 9)];
    if ([2, 5, 8].every((slot: number): boolean => (face[slot] ?? 0) > -1e-9)) kept.push(...face);
  }
  return { corners: Float64Array.from(kept) };
}

void test('a leg is found on its own side of the body', (): void => {
  assert.ok(Math.abs(legCentre(legOnly(legs(), 'left'), 0.5).x - LEG.apart) < 1e-3);
  assert.ok(Math.abs(legCentre(legOnly(legs(), 'right'), 0.5).x + LEG.apart) < 1e-3);
  assert.throws((): unknown => legCentre(legOnly(legs(), 'left'), 2));
});

void test('a point on the leg lies as far over the skin as it is lifted, and nothing is found where there is no leg', (): void => {
  for (const side of ['left', 'right'] as const) {
    const leg: Soup = legOnly(legs(), side);
    for (let column: number = 0; column < NET.columns; column += 1) {
      const at: Vector3 = must(onLeg(leg, outAt(side, column), 0.5, NET.lift) ?? undefined, `${side} ${column}`);
      const over: number = Math.hypot(at.x - (side === 'left' ? LEG.apart : -LEG.apart), at.z) - LEG.radius;
      assert.ok(over > NET.lift * 0.9 && over < NET.lift * 1.01, `${side} ${over}`);
    }
  }
  assert.equal(onLeg(frontOf(legOnly(legs(), 'left')), new Vector3(0, 0, -1), 0.5, NET.lift), null);
});

void test('the drawn net repeats without a seam and leaves most of the skin open', (): void => {
  for (let step: number = 0; step < 1; step += 0.05) {
    assert.ok(Math.abs(strandDistance(0, step) - strandDistance(1, step)) < 1e-9);
    assert.ok(Math.abs(strandDistance(step, 0) - strandDistance(step, 1)) < 1e-9);
  }
  assert.equal(strandShare(0, 0), 1);
  assert.equal(strandShare(0.5, 0), 0);
  const size: number = 64;
  const pixels: Uint8Array = netPixels(size);
  assert.equal(pixels.length, size * size * 3);
  let open: number = 0;
  for (let at: number = 0; at < pixels.length; at += 3) if (must(pixels[at], 'red') > 180) open += 1;
  const share: number = open / (size * size);
  assert.ok(share > 0.5 && share < 0.85, `${share} of the skin shows`);
});
