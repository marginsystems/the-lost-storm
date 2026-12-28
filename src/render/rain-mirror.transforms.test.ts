import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Camera, Color } from 'three';
import { Group, PerspectiveCamera, Scene, WebGLRenderTarget } from 'three';
import { createRainMirror, reflectFloor, type MirrorRenderer, type RainMirror } from './rain-mirror.ts';

void test('a fresh reflection shares current transforms with the main view, even for hidden floor receivers', (): void => {
  const scene: Scene = new Scene();
  const root: Group = new Group();
  const receiver: Group = new Group();
  const actor: Group = new Group();
  scene.add(root);
  const clouds = new Group();
  clouds.visible = false;
  root.add(receiver, actor, clouds);
  const unbind = reflectFloor(scene, { root, clouds, receivers: [receiver], height: 0, rain: 0.5 }, 0.8);
  const eye: PerspectiveCamera = new PerspectiveCamera(40, 1.8, 1, 200);
  eye.position.set(10, 14, 12);
  eye.lookAt(0, 0, 0);
  const mirror: RainMirror = createRainMirror(4);
  const target: WebGLRenderTarget = new WebGLRenderTarget(1920, 1080);
  let updates: number = 0;
  let reflections: number = 0;
  let fail: boolean = false;
  const renderer: MirrorRenderer = {
    shadowMap: { autoUpdate: true, needsUpdate: false },
    getClearColor(out: Color): Color { return out.set(0); },
    getClearAlpha(): number { return 1; },
    setClearColor(): void {},
    setRenderTarget(): void {},
    render(view: Scene, camera: Camera): void {
      if (view.matrixWorldAutoUpdate) {
        view.updateMatrixWorld();
        updates += 1;
      }
      if (camera === mirror.camera) reflections += 1;
      assert.equal(receiver.visible, camera === eye);
      assert.equal(clouds.visible, camera === mirror.camera);
      assert.equal(receiver.matrixWorld.elements[12], root.position.x + receiver.position.x);
      assert.equal(actor.matrixWorld.elements[12], root.position.x + actor.position.x);
      if (camera === eye && fail) throw new Error('main draw failed');
    },
  };
  const step = (seconds: number = 0): void => {
    root.position.x += 1;
    receiver.position.x += 2;
    actor.position.x -= 2;
    mirror.draw(renderer, scene, eye, target, seconds);
    assert.equal(scene.matrixWorldAutoUpdate, true);
  };
  step();
  step();
  assert.deepEqual([updates, reflections], [2, 2]);
  step(1 / 30);
  step(1 / 30);
  assert.deepEqual([updates, reflections], [4, 3]);
  fail = true;
  assert.throws((): void => step(), /main draw failed/);
  assert.equal(scene.matrixWorldAutoUpdate, true);
  assert.equal(clouds.visible, false);
  fail = false;
  scene.matrixWorldAutoUpdate = false;
  mirror.draw(renderer, scene, eye, target);
  assert.equal(scene.matrixWorldAutoUpdate, false);
  assert.deepEqual([updates, reflections], [5, 5]);
  scene.matrixWorldAutoUpdate = true;
  unbind();
  step();
  assert.deepEqual([updates, reflections], [6, 5]);
  mirror.dispose();
  target.dispose();
});
