import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CylinderGeometry, Vector3 } from 'three';
import { outermost, radians, type Soup } from './mage-cloth-shape.ts';
import { legCraft } from './traveller-legs.ts';
import type { Ornament } from './traveller-regalia.ts';

const LEGS = [{ axis: -0.091, radius: 0.064 }, { axis: 0.091, radius: 0.076 }] as const;
const CENTRE: number = -0.043;

function plates(): Ornament[] {
  const trousers: number[] = [];
  for (const { axis, radius } of LEGS) {
    const leg = new CylinderGeometry(radius, radius, 0.42, 48).translate(axis, 0.7, CENTRE);
    trousers.push(...leg.toNonIndexed().getAttribute('position').array);
  }
  return legCraft('Ranger_Legs', { corners: Float64Array.from(trousers) }, 'plate');
}

void test('both cuisses narrow toward the knee and stay close through the sliding overlap', (): void => {
  const faces: number[] = [];
  for (const { cut } of plates()) {
    if (cut.material !== 'steel') continue;
    for (const index of cut.indices) faces.push(...cut.positions.slice(index * 3, index * 3 + 3));
  }
  const steel: Soup = { corners: Float64Array.from(faces) };
  for (const { axis, radius } of LEGS) {
    const clearance = (height: number, angle: number): number => {
      const ray = new Vector3(Math.sign(axis) * Math.sin(radians(angle)), 0, Math.cos(radians(angle)));
      return outermost(steel, new Vector3(axis, height, CENTRE), ray, 0.11) - radius;
    };
    const coverage = (height: number): number => {
      let degrees: number = 0;
      for (let angle = -60; angle <= 90; angle += 2) {
        if (clearance(height, angle) > 0) degrees += 2;
      }
      return degrees;
    };
    const lower: number = coverage(0.74);
    assert.ok(lower >= 96 && lower <= 116 && coverage(0.81) > lower + 8);
    for (let mm = 605; mm <= 820; mm += 5) {
      for (const angle of [-24, 0, 24]) {
        const gap: number = clearance(mm / 1000, angle);
        assert.ok(gap > 0.004 && gap < 0.014, `front relief ${gap} at ${mm} mm, ${angle} degrees`);
      }
    }
    assert.ok(clearance(0.645, 90) > 0.008 && clearance(0.645, 90) < 0.013);
    assert.ok(clearance(0.59, 0) > 0 && clearance(0.605, 180) < 0);
  }
});

void test('inner and outer knee rivets are anchored on the fitted metal on each leg', (): void => {
  const parts: Ornament[] = plates();
  const surface: Vector3[] = [];
  for (const { cut } of parts) {
    if (cut.material !== 'steel') continue;
    for (let i: number = 0; i < cut.positions.length; i += 3) surface.push(new Vector3().fromArray(cut.positions, i));
  }
  for (const { axis, radius } of LEGS) {
    const knee = parts.filter(({ pin }: Ornament): boolean => pin !== undefined && pin.x * axis > 0 && pin.y < 0.67);
    const inner = knee.find(({ pin }: Ornament): boolean => pin !== undefined && Math.abs(pin.x) < Math.abs(axis));
    const pivot = knee.find(({ pin }: Ornament): boolean => pin !== undefined && Math.abs(pin.x) > Math.abs(axis) + radius);
    for (const point of [inner?.pin, pivot?.pin]) {
      assert.ok(point !== undefined);
      assert.ok(surface.some((at: Vector3): boolean => at.distanceTo(point) < 0.0001));
    }
  }
});
