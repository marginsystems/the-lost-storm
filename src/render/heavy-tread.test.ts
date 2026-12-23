import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Object3D } from 'three';
import type { Mote } from './hit-matter.ts';
import type { Tread, TreadWatch } from './heavy-tread.ts';
import { HEAVY_TREAD, landingTreads, leaveTread, takeTreads, treadMotes, watchTreads } from './heavy-tread.ts';

const SCALE: number = 1.3;
const STEP: Tread = { x: 2, z: 3, dirX: 0, dirZ: 1, weight: 0.5 };

interface Walker {
  readonly foot: Object3D;
  readonly treads: Tread[];
  readonly watch: TreadWatch;
}

function walker(): Walker {
  const root: Object3D = new Object3D();
  const foot: Object3D = new Object3D();
  foot.name = 'ball_l';
  root.add(foot);
  const treads: Tread[] = [];
  return { foot, treads, watch: watchTreads(root, SCALE, (tread: Tread): void => void treads.push(tread)) };
}

function lift({ foot, watch }: Walker, heights: readonly number[], seen: boolean = true, deadTime: number = 0, floor: number = 0): void {
  for (const height of heights) {
    foot.position.set(1, floor + height, 2);
    foot.updateMatrixWorld(true);
    watch({ facing: 0, gait: 1.6, deadTime }, { seen, floor });
  }
}

void test('a giant leaves one tread each time a foot comes down, where the foot is', (): void => {
  const walking: Walker = walker();
  lift(walking, [0, 0.1, 0.25, 0.3, 0.2, 0.05, 0, 0, 0.01, 0.2, 0.3, 0.04, 0]);
  assert.equal(walking.treads.length, 2);
  assert.deepEqual(walking.treads.map(({ x, z }): number[] => [x, z]), [[1, 2], [1, 2]]);
});

void test('a foot that only shuffles, is out of sight or belongs to a body that fell leaves nothing', (): void => {
  const idle: Walker = walker();
  lift(idle, [0, 0.05, 0.1, 0.05, 0]);
  lift(idle, [0.3, 0], false);
  lift(idle, [0.3, 0], true, 0.4);
  assert.equal(idle.treads.length, 0);
});

void test('the floor may be high up, and a leap lands harder than a step', (): void => {
  const step: Walker = walker();
  lift(step, [0.3, 0], true, 0, 4);
  const leap: Walker = walker();
  lift(leap, [1.4, 0], true, 0, 4);
  const [first, second]: (Tread | undefined)[] = [step.treads[0], leap.treads[0]];
  assert.ok(first !== undefined && second !== undefined && second.weight > first.weight);
});

void test('a wet floor adds drops, and the drops and grit hop up from the sole', (): void => {
  const dry: Mote[] = treadMotes(STEP, false, 1, (): number => 0.5);
  const wet: Mote[] = treadMotes(STEP, true, 1, (): number => 0.5);
  assert.ok(wet.length > dry.length);
  assert.ok(wet.every(({ y, vy }: Mote): boolean => y < 0.3 && vy > 0));
});

void test('a leap lands on two feet, side by side across the way it flew', (): void => {
  const [left, right]: readonly Tread[] = landingTreads({ x: 5, z: 5 }, { x: 0, z: 1 });
  assert.ok(left !== undefined && right !== undefined);
  assert.ok(Math.abs(left.x - right.x) > 0.3 && left.z === right.z);
});

void test('treads wait until the effects take them, and never pile up', (): void => {
  takeTreads();
  for (let left: number = 0; left < HEAVY_TREAD.most * 2; left += 1) leaveTread(STEP);
  assert.equal(takeTreads().length, HEAVY_TREAD.most);
  assert.equal(takeTreads().length, 0);
});
