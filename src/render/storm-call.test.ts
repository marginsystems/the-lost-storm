import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Scene } from 'three';
import type { BurstOptions, ParticleSystem } from './particles.ts';
import { callLight, createStormCalls, STORM_CALL } from './storm-call.ts';
import type { StormCalls } from './storm-call.ts';

function particles(bursts: BurstOptions[]): ParticleSystem {
  return {
    burst: (options: BurstOptions): void => void bursts.push(options),
    update: (): void => undefined,
    clear: (): void => undefined,
    setDensity: (): void => undefined,
  };
}

function calls(scene: Scene, bursts: BurstOptions[], still: boolean): StormCalls {
  return createStormCalls({ scene, particles: particles(bursts), reducedMotion: (): boolean => still });
}

void test('a call waits for the raised hand, lands once and leaves nothing behind', (): void => {
  const scene: Scene = new Scene();
  const bursts: BurstOptions[] = [];
  const storm: StormCalls = calls(scene, bursts, false);
  storm.call(2, 3);
  storm.step(STORM_CALL.delay / 2);
  assert.equal(scene.children.length, 0);
  storm.step(STORM_CALL.delay);
  assert.equal(scene.children.length, 2);
  assert.equal(bursts.length, 1);
  storm.step(STORM_CALL.lasts + 0.01);
  assert.equal(scene.children.length, 0);
  assert.equal(storm.count(), 0);
});

void test('with reduced motion only the soft light on the ground shows', (): void => {
  const scene: Scene = new Scene();
  const bursts: BurstOptions[] = [];
  const storm: StormCalls = calls(scene, bursts, true);
  storm.call(2, 3, 0);
  storm.step(0.01);
  assert.equal(scene.children.length, 1);
  assert.equal(bursts.length, 0);
});

void test('a crowd calling at once never keeps more than the limit', (): void => {
  const scene: Scene = new Scene();
  const storm: StormCalls = calls(scene, [], false);
  for (let at: number = 0; at < STORM_CALL.most + 5; at += 1) storm.call(at, 0, 0);
  storm.step(0.01);
  assert.equal(storm.count(), STORM_CALL.most);
  assert.equal(scene.children.length, STORM_CALL.most * 2);
  storm.clear();
  assert.equal(scene.children.length, 0);
});

void test('the light starts full, ends at nothing and never brightens past its start', (): void => {
  assert.equal(callLight(0), 1);
  assert.equal(callLight(1), 0);
  for (let share: number = 0; share <= 1; share += 0.05) assert.ok(callLight(share) <= 1 && callLight(share) >= 0);
});
