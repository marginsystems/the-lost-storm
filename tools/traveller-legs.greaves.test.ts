import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, CylinderGeometry, Vector3 } from 'three';
import type { Soup } from './mage-cloth-shape.ts';
import { fitLeg, legCraft } from './traveller-legs.ts';
import type { Ornament } from './traveller-regalia.ts';

function boots(): Soup {
  const corners: number[] = [];
  for (const x of [-0.091, 0.091]) {
    const shaft = new CylinderGeometry(0.067, 0.053, 0.49, 24).translate(x, 0.29, -0.065);
    const foot = new BoxGeometry(0.1, 0.078, 0.29).translate(x, 0.039, 0.015);
    for (const mesh of [shaft, foot]) corners.push(...mesh.toNonIndexed().getAttribute('position').array);
  }
  return { corners: Float64Array.from(corners) };
}

void test('both metal boot rims turn in toward the knee and clear the folded leather without a deep shelf', (): void => {
  const leather: Soup = boots();
  for (const material of ['mail', 'plate'] as const) {
    const parts: Ornament[] = legCraft('Ranger_Feet', leather, material);
    for (const side of [-1, 1]) {
      const axis: number = side * 0.091;
      const front: number[] = [];
      const lip: number[] = [];
      for (const { cut } of parts) {
        if (cut.material !== 'steel') continue;
        for (let index: number = 0; index < cut.positions.length; index += 3) {
          const at = new Vector3().fromArray(cut.positions, index);
          if (Math.abs(at.x - axis) > 0.001) continue;
          if (at.y > 0.43 && at.y < 0.46) front.push(at.z);
          if (at.y > 0.52) lip.push(at.z);
        }
      }
      const cuff = fitLeg('Ranger_Feet', new Vector3(axis, 0.45, 0.066));
      assert.ok(Math.max(...front) > cuff.z && Math.max(...front) < cuff.z + 0.02);
      assert.ok(Math.max(...lip) < Math.max(...front) - 0.009);
      assert.ok(Math.max(...lip) - Math.min(...lip) < 0.025);
      assert.ok(Math.max(...lip) > 0.014 && Math.max(...lip) < 0.028);
    }
  }
});
