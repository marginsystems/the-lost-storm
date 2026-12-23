import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { Color, Group, Mesh, ShaderMaterial } from 'three';
import type { VfxLightning } from '../../sim/content/types.ts';
import type { EffectKit } from './effect-kit.ts';
import { createEffectKit, KIT_BUDGETS } from './effect-kit.ts';
import type { ParticleSystem } from './particles.ts';

const QUIET: ParticleSystem = { burst(): void {}, setDensity(): void {}, update(): void {}, clear(): void {} };
const BOLT: VfxLightning = { forks: 2, glow: 1.25, afterglow: 0.2, jitter: 0.5, width: 1.7, core: 0.95 };
const BLUE: Color = new Color('#9be1ff');
const FRAME: number = 1 / 60;

function isLane(object: Object3D): boolean {
  return object.visible && object instanceof Mesh && object.material instanceof ShaderMaterial && object.material.uniforms['uLane']?.value === 1;
}

function litLanes(scene: Group): number {
  return scene.children.filter(isLane).length;
}

function flown(look: VfxLightning | null): { readonly scene: Group; readonly kit: EffectKit } {
  const scene: Group = new Group();
  const kit: EffectKit = createEffectKit(scene, QUIET, (): void => {}, () => KIT_BUDGETS.desktop, (): number => 0.5);
  for (let step: number = 0; step < 6; step += 1) {
    kit.carry(7, step * 0.45, 1.25, 0, 1, 0, BLUE, look, 0, 0, FRAME);
    kit.update(FRAME);
  }
  return { scene, kit };
}

void test('a flying bolt lights the floor it passes over', (): void => {
  assert.equal(litLanes(flown(BOLT).scene), 1);
});

void test('a shot with a body of its own lays no lane of light', (): void => {
  assert.equal(litLanes(flown(null).scene), 0);
});

void test('the light on the floor fades once the bolt is spent instead of vanishing in one frame', (): void => {
  const { scene, kit } = flown(BOLT);
  kit.drop(7);
  kit.update(FRAME);
  assert.equal(litLanes(scene), 1);
  for (let step: number = 0; step < 60; step += 1) kit.update(FRAME);
  assert.equal(litLanes(scene), 0);
});
