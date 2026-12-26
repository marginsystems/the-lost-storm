import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { Color, Points, Scene } from 'three';
import type { BurstOptions, ParticleSystem } from './particles.ts';
import { createParticles } from './particles.ts';

const SPARK: BurstOptions = { x: 1, y: 1, z: 1, count: 6, color: new Color(1, 0.5, 0), speed: { min: 1, max: 2 }, lift: { min: 1, max: 2 }, life: { min: 0.2, max: 0.3 }, size: { min: 0.2, max: 0.4 }, gravity: 1, drag: 1, dirX: 0, dirZ: 1, spread: 1, jitter: 0.2 };

function field(): { readonly particles: ParticleSystem; readonly shown: () => boolean } {
  const scene: Scene = new Scene();
  const particles: ParticleSystem = createParticles(scene);
  const points: Object3D | undefined = scene.children.find((child: Object3D): boolean => child instanceof Points);
  assert.ok(points !== undefined);
  return { particles, shown: (): boolean => points.visible };
}

void test('the field is drawn only while a spark is alive', (): void => {
  const { particles, shown } = field();
  assert.equal(shown(), false, 'nothing has burst yet');
  particles.burst(SPARK);
  particles.update(0.01);
  assert.equal(shown(), true, 'the first frame after a burst shows it');
  for (let frame: number = 0; frame < 40; frame += 1) particles.update(0.01);
  assert.equal(shown(), false, 'every spark has died');
  particles.burst(SPARK);
  particles.update(0.01);
  assert.equal(shown(), true, 'a later burst brings it back');
});

void test('clearing the field takes it off the screen at once', (): void => {
  const { particles, shown } = field();
  particles.burst(SPARK);
  particles.update(0.01);
  particles.clear();
  assert.equal(shown(), false);
});
