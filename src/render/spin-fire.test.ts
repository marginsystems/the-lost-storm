import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, InstancedBufferGeometry, Mesh, MeshStandardMaterial, type Object3D, ShaderLib, Vector3 } from 'three';
import type { IUniform } from 'three';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { must } from '../../test/support.ts';
import { shapeArena } from '../../test/shape-support.ts';
import { createSpinFire, spinContact, type SpinCut, type SpinFire } from './spin-fire.ts';
import { FLAME_FRAGMENT, FLAME_VERTEX } from './spin-flame.ts';
import { collectSkillLights, holdSpinLight } from './skill-lights.ts';
import { createHotSteel, forgeSteel, registerSteel } from './wheelsteel.ts';

function cut(x: number): SpinCut {
  return { hilt: new Vector3(x, 1, 0), tip: new Vector3(x, 1, 1) };
}

function densities(frames: number): number[] {
  const parent: Group = new Group();
  const fire: SpinFire = createSpinFire(parent, (): number => 0.25);
  for (let tick: number = 1; tick <= frames; tick += 1) {
    fire.kindle(cut((tick - 1) / frames), cut(tick / frames), cut(0), 1, 0);
  }
  fire.step(0.01, 0.01);
  const counts: number[] = parent.children.map((child: Object3D): number => {
    assert.ok(child instanceof Mesh && child.geometry instanceof InstancedBufferGeometry);
    assert.ok(child.geometry.instanceCount > 0);
    return child.geometry.instanceCount;
  });
  fire.dispose();
  assert.equal(parent.children.length, 0);
  return counts;
}

void test('the same travel emits the same sparks and flame across frame rates', (): void => {
  assert.deepEqual(densities(4), densities(24));
});

void test('the blade lights its own wake and cools without leaving stray light or particles', (): void => {
  const world = shapeArena([]);
  const parent: Group = new Group();
  const fire: SpinFire = createSpinFire(parent, (): number => 0.25);
  fire.kindle(cut(0), cut(0), cut(0), 1, 0);
  fire.kindle(cut(0), cut(1), cut(0), 0, 0);
  assert.equal(fire.light(), null);
  fire.kindle(cut(0), cut(1), cut(0), 1, 0);
  const hot = must(fire.light(), 'fire');
  assert.equal(hot.x, 1);
  assert.equal(hot.tail?.dx, -1);
  holdSpinLight(world.player, hot);
  assert.ok(collectSkillLights(world).includes(hot));
  fire.step(0.04, 0.04);
  assert.ok(must(fire.light(), 'dying').strength < hot.strength);
  for (let tick: number = 1; tick < 60; tick += 1) fire.step(1 / 60, tick / 60);
  holdSpinLight(world.player, fire.light());
  assert.equal(fire.light(), null);
  assert.ok(!collectSkillLights(world).includes(hot));
  for (const mesh of parent.children) assert.ok(!mesh.visible);
  fire.dispose();
});

void test('only direct spinning hits throw hot shavings along the swing', (): void => {
  const { content } = shapeArena([]);
  const skill = must(content.skills.get('cleave_millwheel'), 'wheel');
  const hit = { direction: { x: 1, z: 0 }, pos: { x: 1, z: 0 }, burn: false, crit: false, amount: 20, skill };
  const bursts: number[] = [];
  const spray = (x: number): void => { bursts.push(x); };
  spinContact({ ...hit, burn: true }, spray);
  spinContact({ ...hit, amount: 0 }, spray);
  spinContact({ ...hit, skill: must(content.skills.get('cleave'), 'cleave') }, spray);
  assert.equal(bursts.length, 0);
  spinContact(hit, spray);
  assert.equal(bursts.length, 1);
  assert.ok(must(bursts[0], 'contact point') < hit.pos.x);
});

void test('only held Wheelsteel heats, and changing hands clears the old material', (): void => {
  const material: MeshStandardMaterial = new MeshStandardMaterial();
  assert.equal(registerSteel(material), null);
  material.name = 'Wheelsteel';
  const first: IUniform<number> = must(registerSteel(material), 'first sword');
  const second: IUniform<number> = must(registerSteel(material.clone()), 'second sword');
  const steel = createHotSteel();
  steel.take(new Mesh(undefined, material));
  steel.step(0, 1);
  const hot: number = first.value;
  assert.ok(hot > 0 && second.value === 0);
  steel.step(0.1, 0);
  assert.ok(first.value > 0 && first.value < hot);
  steel.take(null);
  assert.equal(first.value, 0);
  const shader = { ...ShaderLib.standard, uniforms: {} };
  forgeSteel(shader, first);
  assert.ok(shader.fragmentShader.includes('firelight * hot'));
  assert.ok(shader.vertexShader.includes('vSteel = position.xy'));
  for (const source of [FLAME_FRAGMENT, FLAME_VERTEX]) assert.deepEqual(unsafeGlsl(source), []);
});
