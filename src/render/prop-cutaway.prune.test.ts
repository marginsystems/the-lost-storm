import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PerspectiveCamera } from 'three';
import type { Point3 } from './terrain-sight.ts';
import { aimCutaway, claimCutaway, CUTAWAY, CUTAWAY_UNIFORMS, resetCutaway, setCutawayCompany } from './prop-cutaway.ts';

void test('neededRadius skips terrain occlusion checks for companions whose screen radius cannot exceed needed and checks wider companions', (): void => {
  const camera: PerspectiveCamera = new PerspectiveCamera(30, 1.6, 1, 220);
  camera.position.set(0, 14, 14);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();

  let closeCompanionChecks: number = 0;
  let wideCompanionChecks: number = 0;
  const claim: symbol = claimCutaway([], {
    drawnHeight: (): number | null => null,
    blocks(_eye: Point3, target: Point3): boolean {
      const dist: number = Math.hypot(target.x, target.z);
      if (dist < 0.01) return true;
      if (dist < 0.2) {
        closeCompanionChecks += 1;
        return false;
      }
      wideCompanionChecks += 1;
      return true;
    },
  });
  try {
    const hero = { x: 0, z: 0, floor: 0 };
    setCutawayCompany([
      { x: 0.05, z: 0, floor: 0 },
      { x: -0.05, z: 0, floor: 0 },
      { x: 0, z: 0.05, floor: 0 },
    ]);
    aimCutaway(camera, hero, 1600, 1000, 1 / 60);
    assert.equal(closeCompanionChecks, 0);
    const baselineRadius: number = CUTAWAY_UNIFORMS.uCutRadius.value;
    assert.ok(baselineRadius >= CUTAWAY.radius * 1000 - 1);

    setCutawayCompany([
      { x: 0.05, z: 0, floor: 0 },
      { x: 3.5, z: 0, floor: 0 },
    ]);
    aimCutaway(camera, hero, 1600, 1000, 1 / 60);
    assert.equal(closeCompanionChecks, 0);
    assert.ok(wideCompanionChecks > 0);
    assert.ok(CUTAWAY_UNIFORMS.uCutRadius.value > baselineRadius);
  } finally {
    resetCutaway(claim);
  }
  assert.equal(CUTAWAY_UNIFORMS.uCutLevel.value, 0);
  aimCutaway(camera, { x: 0, z: 0, floor: 0 }, 1600, 800, 1 / 60);
  assert.equal(CUTAWAY_UNIFORMS.uCutRadius.value, CUTAWAY.radius * 800);
  assert.equal(CUTAWAY_UNIFORMS.uCutLevel.value, 0);
});
