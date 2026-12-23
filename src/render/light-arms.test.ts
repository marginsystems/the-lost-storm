import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BoxGeometry, Mesh, ShaderMaterial } from 'three';
import { Color } from 'three';
import { groundLightExtent } from './ground-light.ts';
import type { ArmShape, LightArms } from './light-arms.ts';
import { createLightArms, hotCore } from './light-arms.ts';

const STORM: Color = new Color('#8fd8ff');
const FIRE: Color = new Color('#ff7a2a');
const HEADING: number = 0.7;
const SHAPE: ArmShape = { arms: 3, arc: 1.5, pitch: 0.3, taper: 0.8, wobble: 0.1, halo: { width: 0.3, strength: 0.8 }, core: { width: 0.06, strength: 2, grain: 0.2 } };

function numberOf(mesh: Mesh<BoxGeometry, ShaderMaterial> | undefined, name: string): number {
  const value: unknown = mesh?.material.uniforms[name]?.value;
  assert.ok(typeof value === 'number', name);
  return value;
}

void test('each arm is a soft glow with a thin hot core that lies in it, breaks with it and turns with it', (): void => {
  const arms: LightArms = createLightArms(STORM, 2, HEADING, SHAPE);
  const [halo, core] = arms.meshes;
  arms.pose({ front: 0.5, turn: 0.4, strength: 1, time: 0.1 });
  for (const name of ['uArms', 'uArc', 'uPitch', 'uTaper', 'uWobble', 'uSeed', 'uFront']) assert.equal(numberOf(core, name), numberOf(halo, name), name);
  assert.equal(numberOf(core, 'uWidth'), SHAPE.core.width);
  assert.equal(numberOf(halo, 'uWidth'), SHAPE.halo.width);
  assert.ok(numberOf(core, 'uStrength') > numberOf(halo, 'uStrength'));
  assert.equal(core?.rotation.z, halo?.rotation.z);
  assert.equal(core?.rotation.z, HEADING + 0.4);
});

void test('the core fades sooner than the glow around it', (): void => {
  const arms: LightArms = createLightArms(STORM, 2, HEADING, SHAPE);
  const [halo, core] = arms.meshes;
  arms.pose({ front: 1, turn: 0, strength: 0.5, time: 0 });
  assert.equal(numberOf(halo, 'uStrength'), SHAPE.halo.strength * 0.5);
  assert.equal(numberOf(core, 'uStrength'), SHAPE.core.strength * 0.25);
});

void test('a cold spell burns white at the core and a fire spell burns yellow', (): void => {
  const cold: Color = hotCore(STORM);
  const warm: Color = hotCore(FIRE);
  assert.ok(cold.b >= cold.r);
  assert.ok(warm.r > warm.g && warm.g > warm.b * 1.5);
});

void test('the box of a spiral leaves room for the arm that reaches furthest', (): void => {
  const form = { kind: 'round', radius: 2, inner: 0, arc: SHAPE.arc } as const;
  const look = { fill: 0, band: 1, width: SHAPE.halo.width, wobble: SHAPE.wobble };
  const furthest: number = 2 * SHAPE.pitch * SHAPE.arc * 0.5;
  assert.ok(Math.abs(groundLightExtent(form, { ...look, pitch: SHAPE.pitch }) - groundLightExtent(form, look) - furthest) < 1e-9);
});
