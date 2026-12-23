import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MeshStandardMaterialParameters, Object3D } from 'three';
import { BackSide, BoxGeometry, DataTexture, DoubleSide, Fog, FrontSide, Material, Mesh, MeshDepthMaterial, MeshStandardMaterial, Points, PointsMaterial, Scene } from 'three';
import type { SteadyShadows } from '../three-kit/steady-shadows.ts';
import { createSteadyShadows } from '../three-kit/steady-shadows.ts';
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

void test('a mesh with a shadow material of its own compiles it with the map, side and cut-out three gives it when it draws', async (): Promise<void> => {
  const { mesh, scene } = bench(true);
  const map: DataTexture = new DataTexture(new Uint8Array(4), 1, 1);
  const own: MeshDepthMaterial = new MeshDepthMaterial();
  mesh.material = new MeshStandardMaterial({ map, side: DoubleSide, alphaTest: 0.3 });
  mesh.customDepthMaterial = own;
  const worn: unknown[] = [];
  await compileWithShadows(scene, scene, true, (): Promise<Object3D> => {
    worn.push(mesh.material, own.map, own.side, own.alphaTest);
    return Promise.resolve(scene);
  });
  assert.deepEqual(worn.slice(4), [own, map, DoubleSide, 0.3]);
});

void test('a shadow material two meshes share is left as it was found once they are compiled', async (): Promise<void> => {
  const { mesh, scene, compile } = bench(true);
  const own: MeshDepthMaterial = new MeshDepthMaterial();
  const other: Mesh = new Mesh(new BoxGeometry());
  other.castShadow = true;
  scene.add(other);
  for (const caster of [mesh, other]) {
    caster.material = new MeshStandardMaterial({ side: DoubleSide, map: new DataTexture(new Uint8Array(4), 1, 1) });
    caster.customDepthMaterial = own;
  }
  const worn: readonly unknown[] = [mesh.material, other.material];
  await compileWithShadows(scene, scene, true, compile);
  assert.deepEqual([own.side, own.map, own.visible], [FrontSide, null, true]);
  assert.deepEqual([mesh.material, other.material], worn);
});

void test('a shadow material that meshes of different looks share is compiled for each look', async (): Promise<void> => {
  const { mesh, scene } = bench(true);
  const map: DataTexture = new DataTexture(new Uint8Array(4), 1, 1);
  const own: MeshDepthMaterial = new MeshDepthMaterial();
  const other: Mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial({ map }));
  mesh.material = new MeshStandardMaterial({ side: DoubleSide, alphaTest: 0.3 });
  other.castShadow = true;
  scene.add(other);
  for (const caster of [mesh, other]) caster.customDepthMaterial = own;
  const looks: unknown[] = [];
  await compileWithShadows(scene, scene, true, (): Promise<Object3D> => {
    for (const worn of [mesh.material, other.material]) if (worn instanceof MeshDepthMaterial) looks.push([worn.side, worn.alphaTest, worn.map]);
    return Promise.resolve(scene);
  });
  assert.deepEqual(looks, [[DoubleSide, 0.3, null], [BackSide, 0, map]]);
});

void test('meshes are only ever given one shadow material together when each dresses it for the same program, so compiling any of them readies it for all', async (): Promise<void> => {
  const map: DataTexture = new DataTexture(new Uint8Array(4), 1, 1);
  const looks: readonly MeshStandardMaterialParameters[] = [{}, { map }, { side: DoubleSide }, { map, side: DoubleSide }, { wireframe: true }];
  const steady: SteadyShadows = createSteadyShadows();
  const dressings: Map<unknown, Set<string>> = new Map<unknown, Set<string>>();
  await Promise.all(
    [...looks, ...looks].map((look: MeshStandardMaterialParameters): Promise<Object3D> => {
      const { mesh, scene } = bench(true);
      mesh.material = new MeshStandardMaterial({ ...look, color: 'red' });
      steady.steady(mesh);
      return compileWithShadows(scene, scene, true, (): Promise<Object3D> => {
        const worn: unknown = mesh.material;
        if (worn instanceof MeshDepthMaterial) dressings.set(worn, (dressings.get(worn) ?? new Set<string>()).add([worn.side, worn.map !== null, worn.wireframe, worn.alphaTest].join(' ')));
        return Promise.resolve(scene);
      });
    }),
  );
  assert.equal(dressings.size, looks.length);
  for (const dressing of dressings.values()) assert.equal(dressing.size, 1);
});
