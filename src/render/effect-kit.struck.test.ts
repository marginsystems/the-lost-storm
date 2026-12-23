import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Group, Vector3 } from 'three';
import type { EffectKit } from './effect-kit.ts';
import { createEffectKit, KIT, KIT_BUDGETS } from './effect-kit.ts';
import type { ParticleSystem } from './particles.ts';
import { must } from '../../test/support.ts';

const QUIET: ParticleSystem = { burst(): void {}, setDensity(): void {}, update(): void {}, clear(): void {} };
const GOLD: Color = new Color(0xffd28a);
const CHEST: number = 1.4;
const CLEAR: number = 1;

function lit(act: (kit: EffectKit) => void): Vector3 {
  const places: Vector3[] = [];
  act(createEffectKit(new Group(), QUIET, (x: number, y: number, z: number): void => void places.push(new Vector3(x, y, z)), () => KIT_BUDGETS.desktop));
  return must(places[0], 'a light');
}

void test('the light of a blow stands clear of the struck body, on the side the blow came from', (): void => {
  const at: Vector3 = lit((kit: EffectKit): void => kit.glow(4, -2, GOLD, 0, 0.3, { x: 0, z: -3 }));
  assert.ok(Math.abs(at.x - 4) < 1e-9);
  assert.ok(Math.abs(at.z - (-2 + KIT.bodyLightBack)) < 1e-9);
  assert.ok(at.distanceTo(new Vector3(4, CHEST, -2)) > CLEAR, `${at.distanceTo(new Vector3(4, CHEST, -2))} from the chest`);
});

void test('a blow with no direction lights the body from above', (): void => {
  for (const along of [undefined, { x: 0, z: 0 }]) {
    const at: Vector3 = lit((kit: EffectKit): void => kit.glow(1, 1, GOLD, 0, 0.3, along));
    assert.deepEqual(at.toArray(), [1, KIT.bodyLightHeight, 1]);
  }
});

void test('a burst on the open floor keeps its light low', (): void => {
  const at: Vector3 = lit((kit: EffectKit): void => kit.impact(1, 1, GOLD, { sparks: 0, flash: 0 }, 0.3, 0));
  assert.deepEqual(at.toArray(), [1, KIT.impactHeight, 1]);
});
