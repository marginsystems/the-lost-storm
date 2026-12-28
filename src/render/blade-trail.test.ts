import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Matrix4 } from 'three';
import type { BladeFrame, BladePath } from './blade-path.ts';
import { BLADE_PATH } from './blade-path.ts';
import type { BladeTrail } from './blade-trail.ts';
import { BLADE_TRAIL, bladeTrailKeeper, createBladeTrail, tailShare } from './blade-trail.ts';

const FRAME: number = 1 / 60;

const PATH: BladePath = {
  frames: Array.from({ length: BLADE_PATH.segments + 1 }, (_: unknown, index: number): BladeFrame => ({ time: index / BLADE_PATH.segments, tip: { x: index, y: 1, z: 2 }, hilt: { x: index, y: 1, z: 0 } })),
  from: 0,
  to: 1,
};

function started(weight: number): BladeTrail {
  const trail: BladeTrail = createBladeTrail((): number => 0.5);
  trail.start({ path: PATH, color: new Color(0.5, 0.7, 1), weight });
  return trail;
}

function reachOf(trail: BladeTrail): number {
  return Math.max(...Array.from({ length: BLADE_TRAIL.rows }, (_: unknown, row: number): number => trail.mesh.geometry.getAttribute('position').getZ(row)));
}

function life(trail: BladeTrail): number {
  let seconds: number = 0;
  while (trail.live() && seconds < 2) {
    trail.step(FRAME, 1);
    seconds += FRAME;
  }
  return seconds;
}

void test('a trail shows nothing until the blade starts its strike', (): void => {
  const trail: BladeTrail = started(0);
  trail.step(FRAME, 0);
  assert.equal(trail.mesh.visible, false);
  trail.step(FRAME, 0.3);
  assert.equal(trail.mesh.visible, true);
  assert.equal(trail.mesh.material.uniforms['uHead']?.value, 0.3);
});

void test('a heavy swing reaches further, burns hotter and hangs longer than a light one', (): void => {
  const light: BladeTrail = started(0);
  const heavy: BladeTrail = started(1);
  assert.ok(reachOf(heavy) > reachOf(light));
  assert.ok(Number(heavy.mesh.material.uniforms['uHeat']?.value) > Number(light.mesh.material.uniforms['uHeat']?.value));
  assert.ok(life(heavy) > life(light));
});

void test('a trail waits while the clock is held in a hit-stop', (): void => {
  const trail: BladeTrail = started(1);
  trail.step(FRAME, 1);
  for (let frame: number = 0; frame < 60; frame += 1) trail.step(0, 1);
  assert.equal(trail.live(), true);
  assert.equal(trail.mesh.visible, true);
});

void test('a swing cut short by a dodge keeps the arc it drew and drains at once', (): void => {
  const trail: BladeTrail = started(0);
  trail.step(FRAME, 0.4);
  trail.release();
  trail.step(FRAME, 1);
  assert.equal(trail.head(), 0.4);
  assert.ok(life(trail) <= BLADE_TRAIL.released + FRAME * 2);
  assert.equal(trail.mesh.visible, false);
});

void test('the leading end stays square on the blade and closes to a point once the blade moves on', (): void => {
  const trail: BladeTrail = started(0);
  const part = (): number => Number(trail.mesh.material.uniforms['uPart']?.value);
  trail.step(FRAME, 0.6);
  assert.equal(part(), 0);
  trail.step(FRAME, 1);
  const first: number = part();
  assert.ok(first > 0.5 && first < 1);
  trail.step(FRAME, 1);
  assert.equal(part(), 1);
  const cut: BladeTrail = started(0);
  cut.step(FRAME, 0.4);
  cut.release();
  cut.step(FRAME, 0.5);
  assert.ok(Number(cut.mesh.material.uniforms['uPart']?.value) > 0.5);
});

void test('a swing cut short before the strike leaves nothing', (): void => {
  const trail: BladeTrail = started(0);
  trail.release();
  assert.equal(trail.live(), false);
});

void test('the tail eases out from nothing to all of the arc', (): void => {
  assert.equal(tailShare(0.04, 0.05, 0.2), 0);
  assert.equal(tailShare(0.25, 0.05, 0.2), 1);
  assert.ok(tailShare(0.1, 0.05, 0.2) < 0.25);
});

void test('the trail is placed with the hero and never culled', (): void => {
  const trail: BladeTrail = started(0);
  trail.follow(new Matrix4().makeTranslation(4, 0, 9));
  trail.mesh.updateMatrixWorld();
  assert.equal(trail.mesh.matrixWorld.elements[12], 4);
  assert.equal(trail.mesh.frustumCulled, false);
});

void test('the warm-up keeper shares the shader of a real trail', (): void => {
  const keeper = bladeTrailKeeper(new Color(1, 1, 1));
  const real = createBladeTrail().mesh;
  assert.equal(keeper.visible, true);
  assert.ok(!Array.isArray(keeper.material));
  assert.equal(keeper.material.customProgramCacheKey(), real.material.customProgramCacheKey());
  assert.equal(keeper.material.type, real.material.type);
});

void test('a sharp change of grip softens in the wake while both rows at the blade stay exact', (): void => {
  const trail = started(0);
  const corner: number = Math.round(BLADE_PATH.segments / 4);
  const cut: number = corner * 2;
  const frames = PATH.frames.map((frame: BladeFrame, index: number): BladeFrame => {
    const lift: number = index === corner || index === cut ? 1 : 0;
    return { time: frame.time, hilt: { ...frame.hilt, y: lift }, tip: { ...frame.tip, y: lift } };
  });
  const height = (segment: number): number => trail.mesh.geometry.getAttribute('position').getY(segment * BLADE_TRAIL.rows);
  const progress: number = (cut + 0.5) / BLADE_PATH.segments;
  trail.trace(frames, progress);
  const first: number = height(corner);
  assert.ok(first > 0 && first < 1);
  assert.ok(height(corner - 1) > 0 && height(corner + 1) > 0);
  assert.equal(height(cut), 1);
  assert.equal(height(cut + 1), 0);
  trail.trace(frames, progress);
  assert.equal(height(corner), first);
  trail.dispose();
});
