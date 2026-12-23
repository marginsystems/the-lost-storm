import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Group, Mesh, MeshDepthMaterial, MeshStandardMaterial, Scene } from 'three';
import { missingLines, threeFunction, threeSource } from '../../test/three-source-support.ts';
import type { SteadyShadows } from './steady-shadows.ts';
import { createSteadyShadows } from './steady-shadows.ts';

const FEW = 1;
const CROWD = 40;

function caster(): Mesh {
  const mesh: Mesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial());
  mesh.castShadow = true;
  return mesh;
}

function crowded(shadows: SteadyShadows, active: () => boolean): Scene {
  const scene: Scene = new Scene();
  for (let index: number = 0; index < CROWD; index += 1) scene.add(caster());
  shadows.watch(scene, active);
  return scene;
}

function steadied(mesh: Mesh): boolean {
  return mesh.customDepthMaterial instanceof MeshDepthMaterial;
}

void test('an object that arrives in a crowded scene has its depth material by the next sweep, however far the sweep still has to go', (): void => {
  const shadows: SteadyShadows = createSteadyShadows(FEW);
  const scene: Scene = crowded(shadows, (): boolean => true);
  shadows.sweep(scene);
  const drop: Group = new Group();
  scene.add(drop);
  const pivot: Group = new Group();
  const blade: Mesh = caster();
  drop.add(pivot);
  pivot.add(blade);
  shadows.sweep(scene);
  assert.equal(steadied(blade), true);
});

void test('a copy of a steady model starts without its depth material, which is why an arrival cannot wait for the sweep', (): void => {
  const shadows: SteadyShadows = createSteadyShadows();
  const model: Mesh = caster();
  shadows.steady(model);
  assert.equal(steadied(model), true);
  assert.equal(steadied(model.clone(true)), false);
});

void test('an arrival that is hidden is left for the sweep that finds it shown', (): void => {
  const shadows: SteadyShadows = createSteadyShadows(CROWD * 2);
  const scene: Scene = crowded(shadows, (): boolean => true);
  const hidden: Mesh = caster();
  hidden.visible = false;
  scene.add(hidden);
  shadows.sweep(scene);
  assert.equal(steadied(hidden), false);
  hidden.visible = true;
  shadows.sweep(scene);
  shadows.sweep(scene);
  assert.equal(steadied(hidden), true);
});

void test('nothing is held for later while shadows are off', (): void => {
  const shadows: SteadyShadows = createSteadyShadows(FEW);
  let on: boolean = false;
  const scene: Scene = crowded(shadows, (): boolean => on);
  const drop: Mesh = caster();
  scene.add(drop);
  drop.removeFromParent();
  on = true;
  shadows.sweep(scene);
  assert.equal(steadied(drop), false);
});

void test('three still tells a parent about each child it is given, and still gives a new object no depth material', (): void => {
  const source: string = threeSource('core', 'Object3D.js');
  assert.deepEqual(missingLines(threeFunction(source, 'add( object )'), ['_childaddedEvent.child = object;', 'this.dispatchEvent( _childaddedEvent );']), []);
  assert.deepEqual(missingLines(source, ['this.customDepthMaterial = undefined;']), []);
});
