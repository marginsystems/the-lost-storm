import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Quaternion, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack } from 'three';
import type { Interpolant, KeyframeTrack } from 'three';
import { LinearInterpolant, QuaternionLinearInterpolant } from 'three';
import { must } from '../../test/support.ts';
import { QUICK_FLINCH, quickFlinch, stillFor } from './quick-flinch.ts';

const STILL: number = 0.3;
const LASTS: number = 1.5;
const NEAR: number = 1e-4;
const UP: Vector3 = new Vector3(0, 1, 0);

function turned(angle: number): number[] {
  return new Quaternion().setFromAxisAngle(UP, angle).toArray();
}

function flinchAfter(still: number): AnimationClip {
  const spine: QuaternionKeyframeTrack = new QuaternionKeyframeTrack('spine.quaternion', [0, still, still + 0.4, LASTS], [...turned(0), ...turned(0.01), ...turned(1), ...turned(0)]);
  const foot: QuaternionKeyframeTrack = new QuaternionKeyframeTrack('foot.quaternion', [0], turned(0.2));
  const hips: VectorKeyframeTrack = new VectorKeyframeTrack('hips.position', [0, LASTS], [0, 0, 0, 0, 1.5, 0]);
  return new AnimationClip('hit', LASTS, [spine, foot, hips]);
}

function trackNamed(clip: AnimationClip, name: string): KeyframeTrack {
  return must(clip.tracks.find((track: KeyframeTrack): boolean => track.name === name), name);
}

function valueAt(clip: AnimationClip, name: string, time: number): number[] {
  const track: KeyframeTrack = trackNamed(clip, name);
  const width: number = track.getValueSize();
  const reader: Interpolant = width === 4 ? new QuaternionLinearInterpolant(track.times, track.values, width) : new LinearInterpolant(track.times, track.values, width);
  return Array.from(reader.evaluate(time)).slice(0, width);
}

function close(left: readonly number[], right: readonly number[]): void {
  assert.equal(left.length, right.length);
  for (const [index, value] of left.entries()) assert.ok(Math.abs(value - must(right[index], 'value')) < NEAR, `${left.join()} is not ${right.join()}`);
}

void test('a flinch that stands still first starts with the frame it begins to move', (): void => {
  const slow: AnimationClip = flinchAfter(STILL);
  const start: number = stillFor(slow);
  assert.ok(Math.abs(start - STILL) <= QUICK_FLINCH.step + NEAR, `${start}`);
  const quick: AnimationClip = quickFlinch(slow);
  assert.ok(Math.abs(quick.duration - (LASTS - start)) < NEAR);
  assert.equal(stillFor(quick), 0);
  assert.equal(quick.name, 'hit');
});

void test('from there on it plays the very same motion', (): void => {
  const slow: AnimationClip = flinchAfter(STILL);
  const start: number = stillFor(slow);
  const quick: AnimationClip = quickFlinch(slow);
  for (const time of [0, 0.1, 0.4, 0.9]) {
    for (const name of ['spine.quaternion', 'foot.quaternion', 'hips.position']) close(valueAt(quick, name, time), valueAt(slow, name, time + start));
  }
});

void test('a flinch that moves at once, and a clip that never moves, are left alone', (): void => {
  const brisk: AnimationClip = flinchAfter(0.001);
  assert.equal(quickFlinch(brisk), brisk);
  const statue: AnimationClip = new AnimationClip('hit', 1, [new QuaternionKeyframeTrack('spine.quaternion', [0, 1], [...turned(0.5), ...turned(0.5)])]);
  assert.equal(quickFlinch(statue), statue);
});

void test('fingers that twitch early do not count as the flinch', (): void => {
  const slow: AnimationClip = flinchAfter(STILL);
  slow.tracks.push(new QuaternionKeyframeTrack('index_01_l.quaternion', [0, 0.1, LASTS], [...turned(0), ...turned(2), ...turned(2)]));
  assert.ok(Math.abs(stillFor(slow) - STILL) <= QUICK_FLINCH.step + NEAR);
});
