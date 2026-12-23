import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { Color } from 'three';
import type { SlamTongues } from './slam-tongues.ts';
import { createSlamTongues, SLAM_TONGUES } from './slam-tongues.ts';

interface Tongue {
  readonly arms: number;
  readonly arc: number;
  readonly pitch: number;
}

function covered(tongue: Tongue): number {
  return (tongue.arms * tongue.arc) / (Math.PI * 2);
}

void test('a slam throws out tongues of light with gaps between them, never a closed ring', (): void => {
  const tongues: readonly Tongue[] = [SLAM_TONGUES.long, SLAM_TONGUES.short];
  for (const tongue of tongues) {
    assert.ok(covered(tongue) < 0.85, `${tongue.arms} tongues cover ${covered(tongue)}`);
    assert.ok(tongue.pitch * tongue.arc > 0.4, 'each tongue leans outward instead of lying along a circle');
  }
  const [long, short] = tongues;
  assert.ok(long !== undefined && short !== undefined && long.arms !== short.arms);
});

void test('the tongues run out from the blow, turn as they go, and lie where they are put', (): void => {
  const slam: SlamTongues = createSlamTongues(new Color(0xff7a2a), 4.6, 0.5);
  slam.place(3, 0.1, -2);
  slam.pose(0.1, 1, 0);
  const before: number[] = slam.meshes.map((mesh: Object3D): number => mesh.rotation.z);
  slam.pose(0.6, 1, 0.2);
  assert.ok(slam.meshes.every((mesh: Object3D, index: number): boolean => mesh.rotation.z < (before[index] ?? 0)));
  assert.ok(slam.meshes.every((mesh: Object3D): boolean => mesh.position.x === 3 && mesh.position.z === -2));
});
