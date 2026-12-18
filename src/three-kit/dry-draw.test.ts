import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Camera, Object3D } from 'three';
import { Mesh, PerspectiveCamera, Scene } from 'three';
import { missingLines, threeSource } from '../../test/three-source-support.ts';
import type { DryRenderer } from './dry-draw.ts';
import { compileWhatDraws } from './dry-draw.ts';

interface FakeRenderer extends DryRenderer {
  readonly drawn: Object3D[];
  readonly compiled: { readonly scene: Object3D; readonly target: Scene | null }[];
  clears: number;
}

function fakeRenderer(): FakeRenderer {
  const made: FakeRenderer = {
    drawn: [],
    compiled: [],
    clears: 0,
    render: (scene: Object3D): void => {
      made.drawn.push(scene);
    },
    clear: (): void => {
      made.clears += 1;
    },
    compileAsync: (scene: Object3D, _camera: Camera, targetScene?: Scene | null): Promise<Object3D> => {
      made.compiled.push({ scene, target: targetScene ?? null });
      return Promise.resolve(scene);
    },
  };
  return made;
}

void test('every draw made during the dry run is compiled instead of drawn, and nothing is cleared', async (): Promise<void> => {
  const renderer: FakeRenderer = fakeRenderer();
  const camera: PerspectiveCamera = new PerspectiveCamera();
  const world: Scene = new Scene();
  const quad: Mesh = new Mesh();
  const decals: Scene = new Scene();
  await compileWhatDraws(renderer, (scene: Object3D): boolean => scene === world, (): void => {
    renderer.clear();
    renderer.render(world, camera);
    renderer.render(quad, camera);
    renderer.render(decals, camera);
  });
  assert.deepEqual(renderer.drawn, []);
  assert.equal(renderer.clears, 0);
  assert.deepEqual(renderer.compiled, [
    { scene: quad, target: null },
    { scene: decals, target: decals },
  ]);
});

void test('the renderer draws and clears again after the dry run, even when the run throws', async (): Promise<void> => {
  const renderer: FakeRenderer = fakeRenderer();
  const camera: PerspectiveCamera = new PerspectiveCamera();
  const quad: Mesh = new Mesh();
  assert.throws((): void => {
    void compileWhatDraws(renderer, (): boolean => false, (): void => {
      throw new Error('pass failed');
    });
  });
  await compileWhatDraws(renderer, (): boolean => false, (): void => undefined);
  renderer.render(quad, camera);
  renderer.clear();
  assert.deepEqual(renderer.drawn, [quad]);
  assert.equal(renderer.clears, 1);
});

void test('three still keeps render, clear and compileAsync as fields of the renderer, and a full-screen pass still draws through render', (): void => {
  assert.deepEqual(missingLines(threeSource('renderers', 'WebGLRenderer.js'), ['this.render = function ( scene, camera ) {', 'this.clear = function ( color = true, depth = true, stencil = true ) {', 'this.compileAsync = function ( scene, camera, targetScene = null ) {']), []);
  const pass: string = threeSource('..', 'examples', 'jsm', 'postprocessing', 'Pass.js');
  assert.deepEqual(missingLines(pass, ['renderer.render( this._mesh, _camera );']), []);
});
