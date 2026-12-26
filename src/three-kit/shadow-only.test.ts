import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Light } from 'three';
import { DirectionalLight, MeshBasicMaterial, PerspectiveCamera, Scene } from 'three';
import { missingLines, threeFunction, threeSource } from '../../test/three-source-support.ts';
import type { ShadowDrawer, ShadowOnly } from './shadow-only.ts';
import { shadowOnly } from './shadow-only.ts';

interface Drawn {
  readonly material: MeshBasicMaterial;
  readonly drawer: ShadowDrawer;
  readonly shadows: { readonly shown: boolean; readonly own: boolean; readonly lights: number }[];
}

function shadowMap(): Drawn {
  const material: MeshBasicMaterial = new MeshBasicMaterial();
  const shadows: { readonly shown: boolean; readonly own: boolean; readonly lights: number }[] = [];
  const drawer: ShadowDrawer = {
    render(this: unknown, lights: Light[]): void {
      shadows.push({ shown: material.visible, own: this === drawer, lights: lights.length });
    },
  };
  return { material, drawer, shadows };
}

const LIGHTS: Light[] = [new DirectionalLight()];
const SCENE: Scene = new Scene();
const EYE: PerspectiveCamera = new PerspectiveCamera();

void test('while a frame is drawn the material is out of the view and still in the shadow map', (): void => {
  const { material, drawer, shadows }: Drawn = shadowMap();
  const only: ShadowOnly = shadowOnly(drawer, material);
  const inView: boolean[] = [];
  only.during((): void => {
    inView.push(material.visible);
    drawer.render(LIGHTS, SCENE, EYE);
    inView.push(material.visible);
  });
  assert.deepEqual(inView, [false, false]);
  assert.deepEqual(shadows, [{ shown: true, own: true, lights: 1 }]);
  assert.equal(material.visible, true);
});

void test('a draw outside a frame, such as a warm-up, sees the material as before', (): void => {
  const { material, drawer, shadows }: Drawn = shadowMap();
  shadowOnly(drawer, material);
  drawer.render(LIGHTS, SCENE, EYE);
  assert.equal(shadows[0]?.shown, true);
  assert.equal(material.visible, true);
});

void test('a frame that fails still gives the material back', (): void => {
  const { material, drawer }: Drawn = shadowMap();
  const only: ShadowOnly = shadowOnly(drawer, material);
  assert.throws((): void => only.during((): void => {
    throw new Error('lost');
  }), /lost/);
  assert.equal(material.visible, true);
});

void test('three still chooses what the view draws before it draws the shadow map, and asks the material each time', (): void => {
  const renderer: string = threeSource('renderers', 'WebGLRenderer.js');
  const steps: readonly number[] = ['projectObject( scene, camera, 0, _this.sortObjects );', 'shadowMap.render( shadowsArray, scene, camera );', 'renderScene( currentRenderList, scene, camera );'].map((step: string): number => renderer.indexOf(step));
  assert.ok(steps.every((at: number): boolean => at > 0), 'a step of the frame is gone');
  assert.deepEqual(steps, steps.toSorted((a: number, b: number): number => a - b));
  assert.deepEqual(missingLines(threeFunction(renderer, 'function projectObject'), ['} else if ( material.visible ) {']), []);
  const shadows: string = threeSource('renderers', 'webgl', 'WebGLShadowMap.js');
  assert.deepEqual(missingLines(shadows, ['this.render = function ( lights, scene, camera ) {']), []);
  assert.deepEqual(missingLines(threeFunction(shadows, 'function renderObject'), ['} else if ( material.visible ) {']), []);
});
