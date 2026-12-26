import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Camera } from 'three';
import { Color, Group, HalfFloatType, PerspectiveCamera, Scene, Vector3, WebGLRenderTarget } from 'three';
import { createRainMirror, RAIN_MIRROR_UNIFORMS, reflectFloor, type MirrorRenderer, type RainMirror } from './rain-mirror.ts';

const HEIGHT: number = 1.5;

function viewer(): PerspectiveCamera {
  const eye: PerspectiveCamera = new PerspectiveCamera(40, 1.8, 1, 220);
  eye.position.set(13, 17, 19);
  eye.lookAt(4, HEIGHT, 9);
  eye.updateMatrixWorld();
  return eye;
}

void test('the mirror follows a moving eye over an elevated floor and clips the submerged side', (): void => {
  const eye: PerspectiveCamera = viewer();
  const mirror: RainMirror = createRainMirror(4);
  for (const shift of [0, 1, 3]) {
    eye.position.x += shift;
    assert.ok(mirror.aim(eye, HEIGHT));
    const point: Vector3 = new Vector3(6, HEIGHT, 8);
    const near: Vector3 = point.clone().project(eye);
    const reflected: Vector3 = point.clone().project(mirror.camera);
    assert.ok(Math.abs(near.x - reflected.x) < 1e-6);
    assert.ok(Math.abs(near.y + reflected.y) < 1e-6);
    assert.ok(point.clone().setY(HEIGHT - 0.1).project(mirror.camera).z < -1);
    const raised: Vector3 = point.clone().setY(HEIGHT + 2).project(mirror.camera);
    assert.ok(raised.z > -1 && raised.z < 1);
    assert.ok(raised.y > reflected.y);
  }
  eye.position.y = HEIGHT;
  assert.equal(mirror.aim(eye, HEIGHT), false);
  mirror.dispose();
});

void test('one full-size HDR mirror serves every receiver, restores state on failure and sleeps outside wet zones', (): void => {
  const mirror: RainMirror = createRainMirror(4);
  const target: WebGLRenderTarget = new WebGLRenderTarget(1920, 1080);
  const scene: Scene = new Scene();
  const eye: PerspectiveCamera = viewer();
  const background: Color = new Color(0x527bcc);
  const clear: Color = new Color(0x234567);
  const floor: Group = new Group();
  const hidden: Group = new Group();
  const root: Group = new Group();
  const draws: Camera[] = [];
  hidden.visible = false;
  scene.add(root);
  root.add(floor, hidden);
  scene.background = background;
  let active: WebGLRenderTarget = target;
  let opacity: number = 0.5;
  let fail: Camera | null = null;
  const renderer: MirrorRenderer = {
    shadowMap: { autoUpdate: true, needsUpdate: false },
    getClearColor(out: Color): Color { return out.copy(clear); },
    getClearAlpha(): number { return opacity; },
    setClearColor(color: Color, alpha: number): void {
      clear.copy(color);
      opacity = alpha;
    },
    setRenderTarget(into: WebGLRenderTarget): void { active = into; },
    render(drawn: Scene, camera: Camera): void {
      draws.push(camera);
      assert.equal(drawn, scene);
      assert.equal(hidden.visible, false);
      if (camera === mirror.camera) {
        assert.equal(floor.visible, false);
        assert.equal(drawn.background, null);
        assert.equal(active, mirror.target);
        assert.equal(opacity, 0);
        assert.equal(RAIN_MIRROR_UNIFORMS.uRainMirror.value, null);
      } else {
        assert.equal(active, target);
        assert.equal(floor.visible, true);
        assert.equal(camera, eye);
        assert.equal(drawn.background, background);
        if (RAIN_MIRROR_UNIFORMS.uRainOn.value > 0) {
          assert.equal(RAIN_MIRROR_UNIFORMS.uRainMirror.value, mirror.target.texture);
          assert.equal(renderer.shadowMap.autoUpdate, false);
        }
      }
      if (camera === fail) throw new Error('draw stopped');
    },
  };
  const bind = (wet: number): (() => void) => reflectFloor(scene, { root, receivers: [floor, hidden], height: HEIGHT, rain: 0.8 }, wet);
  const draw = (): void => mirror.draw(renderer, scene, eye, target);
  const release = bind(0.8);
  const stop = bind(0.7);
  release();
  const step = (seconds: number = 1 / 30): void => mirror.draw(renderer, scene, eye, target, seconds);
  step();
  const previous = RAIN_MIRROR_UNIFORMS.uRainLens.value.clone();
  eye.position.x += 0.1;
  step();
  assert.deepEqual(draws, [mirror.camera, eye, eye]);
  assert.deepEqual(RAIN_MIRROR_UNIFORMS.uRainLens.value, previous);
  step();
  assert.notDeepEqual(RAIN_MIRROR_UNIFORMS.uRainLens.value, previous);
  eye.position.x += 2;
  step();
  step(0.25);
  target.setSize(900, 480);
  step();
  assert.deepEqual(draws.slice(3), [mirror.camera, eye, mirror.camera, eye, mirror.camera, eye, mirror.camera, eye]);
  target.setSize(1920, 1080);
  draws.length = 0;
  draw();
  assert.deepEqual(draws, [mirror.camera, eye]);
  assert.deepEqual([mirror.target.width, mirror.target.height, mirror.target.samples], [1920, 1080, 4]);
  assert.equal(mirror.target.texture.type, HalfFloatType);
  target.setSize(2560, 1440);
  draw();
  assert.deepEqual([mirror.target.width, mirror.target.height], [2560, 1440]);
  for (const camera of [mirror.camera, eye]) {
    fail = camera;
    assert.throws(draw, /draw stopped/);
    assert.equal(scene.background, background);
    assert.equal(clear.getHex(), 0x234567);
    assert.equal(renderer.getClearAlpha(), 0.5);
    assert.equal(renderer.shadowMap.autoUpdate, true);
    assert.equal(floor.visible, true);
    assert.equal(hidden.visible, false);
    assert.equal(RAIN_MIRROR_UNIFORMS.uRainMirror.value, null);
  }
  fail = null;
  draws.length = 0;
  root.visible = false;
  draw();
  root.visible = true;
  stop();
  draw();
  assert.deepEqual([mirror.target.width, mirror.target.height], [1, 1]);
  bind(0.1);
  draw();
  assert.deepEqual(draws, [eye, eye, eye]);
  mirror.dispose();
  target.dispose();
});
