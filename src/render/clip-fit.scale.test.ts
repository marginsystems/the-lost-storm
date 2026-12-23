import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { KeyframeTrack } from 'three';
import { AnimationClip, Bone, Group, QuaternionKeyframeTrack, VectorKeyframeTrack } from 'three';
import { fitClip } from './clip-fit.ts';

function body(): Group {
  const root: Group = new Group();
  const arm: Bone = new Bone();
  arm.name = 'arm';
  root.add(arm);
  return root;
}

const TURN: QuaternionKeyframeTrack = new QuaternionKeyframeTrack('arm.quaternion', [0, 1], [0, 0, 0, 1, 0, 0, 0, 1]);

function kept(scale: readonly number[]): string[] {
  const clip: AnimationClip = new AnimationClip('swing', 1, [TURN, new VectorKeyframeTrack('arm.scale', [0, 1], [...scale])]);
  return fitClip(clip, body(), body()).tracks.map((track: KeyframeTrack): string => track.name);
}

void test('a scale track that only repeats the body own scale is dropped, so a body may be built broader or slighter', (): void => {
  assert.deepEqual(kept([1, 1, 1, 1, 1, 1]), ['arm.quaternion']);
  assert.deepEqual(kept([1, 1.0004, 1, 1, 1, 0.9996]), ['arm.quaternion']);
});

void test('a clip that really scales a joint keeps its track', (): void => {
  assert.deepEqual(kept([1, 1, 1, 1.2, 1.2, 1.2]), ['arm.quaternion', 'arm.scale']);
});
