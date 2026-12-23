import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { BoxGeometry, Fog, Material, Mesh, MeshStandardMaterial, Points, PointsMaterial, Scene } from 'three';
import { compileWithShadows } from './shadow-warm.ts';

interface Bench {
  readonly mesh: Mesh;
  readonly scene: Scene;
  readonly compiled: string[];
  readonly compile: () => Promise<Object3D>;
}

function bench(castShadow: boolean): Bench {
  const mesh: Mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  mesh.castShadow = castShadow;
  const scene: Scene = new Scene();
  scene.fog = new Fog(0x000000);
  scene.add(mesh);
  const compiled: string[] = [];
  const compile = (): Promise<Object3D> => {
    const held: unknown = mesh.material;
    compiled.push(`${held instanceof Material ? held.type : 'list'} ${scene.fog === null ? 'clear' : 'fog'}`);
    return Promise.resolve(scene);
  };
  return { mesh, scene, compiled, compile };
}

function typesOf(object: Mesh): string[] {
  return (Array.isArray(object.material) ? object.material : [object.material]).map((material: Material): string => material.type);
}

void test('a caster is compiled as it is seen and, without fog, as it is drawn into the shadow map', async (): Promise<void> => {
  const { mesh, scene, compiled, compile } = bench(true);
  const own: unknown = mesh.material;
  assert.equal(await compileWithShadows(scene, scene, true, compile), scene);
  assert.deepEqual(compiled, ['MeshStandardMaterial fog', 'MeshDepthMaterial clear']);
  assert.equal(mesh.material, own);
  assert.notEqual(scene.fog, null);
});

void test('nothing more is compiled for a mesh that casts no shadow, or while shadows are off', async (): Promise<void> => {
  const plain: Bench = bench(false);
  await compileWithShadows(plain.scene, plain.scene, true, plain.compile);
  assert.deepEqual(plain.compiled, ['MeshStandardMaterial fog']);
  const caster: Bench = bench(true);
  await compileWithShadows(caster.scene, caster.scene, false, caster.compile);
  assert.deepEqual(caster.compiled, ['MeshStandardMaterial fog']);
});

void test('a group compiles each part as it is seen, and only its casters for the shadow map', async (): Promise<void> => {
  const { mesh, scene, compiled } = bench(true);
  const ground: Mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  scene.add(ground);
  await compileWithShadows(scene, scene, true, (): Promise<Object3D> => {
    compiled.push([mesh, ground].flatMap(typesOf).join('+'));
    return Promise.resolve(scene);
  });
  assert.deepEqual(compiled, ['MeshStandardMaterial+MeshStandardMaterial', 'MeshDepthMaterial']);
});

void test('points that cast are compiled for the shadow map too, even when no mesh casts', async (): Promise<void> => {
  const { scene } = bench(false);
  const sparks: Points = new Points(new BoxGeometry(), new PointsMaterial());
  sparks.castShadow = true;
  scene.add(sparks);
  const compiled: string[] = [];
  await compileWithShadows(scene, scene, true, (): Promise<Object3D> => {
    compiled.push(sparks.material instanceof Material ? sparks.material.type : 'list');
    return Promise.resolve(scene);
  });
  assert.deepEqual(compiled, ['PointsMaterial', 'MeshDepthMaterial']);
});
