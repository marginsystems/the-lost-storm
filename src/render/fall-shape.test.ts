import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Bone, Group, VectorKeyframeTrack } from 'three';
import type { CoursePoint, FallShape } from './fall-shape.ts';
import { fallShape, timeFallen } from './fall-shape.ts';

const HANG: readonly [number, number] = [0.8, 1.6];
const DOWN: number = 2;
const END: number = 3;
const HALF: number = 0.6;

interface Hung {
  readonly shape: FallShape;
  readonly heightAt: (time: number) => number;
}

function hangingFall(): Hung {
  const root: Group = new Group();
  const hips: Bone = new Bone();
  hips.name = 'pelvis';
  hips.position.y = 1;
  const head: Bone = new Bone();
  head.position.y = 0.7;
  hips.add(head);
  root.add(hips);
  const times: number[] = [0, 0.4, HANG[0], HANG[1], DOWN, END];
  const heights: number[] = [1, 1, HALF, HALF, 0.05, 0.05];
  const track: VectorKeyframeTrack = new VectorKeyframeTrack('pelvis.position', times, heights.flatMap((y: number): number[] => [0, y, 0]));
  const heightAt = (time: number): number => {
    const next: number = Math.max(1, times.findIndex((at: number): boolean => at >= time));
    const share: number = (time - (times[next - 1] ?? 0)) / ((times[next] ?? 1) - (times[next - 1] ?? 0));
    return (heights[next - 1] ?? 0) + ((heights[next] ?? 0) - (heights[next - 1] ?? 0)) * share;
  };
  return { shape: fallShape(root, new AnimationClip('hang', END, [track]), hips, head), heightAt };
}

function hungShare(times: readonly number[]): number {
  return times.filter((time: number): boolean => time > HANG[0] + 0.05 && time < HANG[1] - 0.05).length / times.length;
}

void test('the way down starts at the buckle, ends on the floor and never turns back', (): void => {
  const { shape } = hangingFall();
  assert.equal(timeFallen(shape, 0), shape.from);
  assert.equal(timeFallen(shape, 1), shape.land);
  let last: number = shape.from;
  for (let share: number = 0; share <= 1; share += 0.02) {
    const time: number = timeFallen(shape, share);
    assert.ok(time >= last);
    last = time;
  }
  assert.ok(shape.course.every((point: CoursePoint, index: number): boolean => index === 0 || point.fallen >= (shape.course[index - 1]?.fallen ?? 0)));
});

void test('a clip that hangs half way down is hurried through the hang', (): void => {
  const { shape, heightAt } = hangingFall();
  const steps: readonly number[] = Array.from({ length: 101 }, (_: unknown, index: number): number => index / 100);
  const even: number = hungShare(steps.map((share: number): number => shape.from + (shape.land - shape.from) * share));
  const led: number = hungShare(steps.map((share: number): number => timeFallen(shape, share)));
  assert.ok(led < even * 0.55, `hangs for ${led} of the fall, ${even} as authored`);
  assert.ok(heightAt(timeFallen(shape, 0.75)) < HALF);
});
