import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Material } from 'three';
import { Color, Matrix4, MeshBasicMaterial, MeshStandardMaterial, Scene, Vector3 } from 'three';
import { missingLines, threeFunction, threeSource } from '../../test/three-source-support.ts';
import type { LampRenderer } from './quiet-lamps.ts';
import { quietLamps } from './quiet-lamps.ts';

interface Lamp {
  readonly color: Color;
  readonly position: Vector3;
}

function lamp(color: number): Lamp {
  return { color: new Color(color), position: new Vector3() };
}

function drawing(scene: Scene, lamps: readonly Lamp[]): LampRenderer {
  const plain: Material = new MeshBasicMaterial();
  const unlit: Material = new MeshStandardMaterial();
  const lit: Material = new MeshStandardMaterial();
  const kept: Map<object, unknown> = new Map<object, unknown>([
    [plain, { uniforms: { opacity: { value: 1 } } }],
    [unlit, { uniforms: { pointLights: { value: [] } } }],
    [lit, { uniforms: { pointLights: { value: lamps } } }],
  ]);
  const opaque: readonly { readonly material: Material }[] = [plain, unlit, lit].map((material: Material): { readonly material: Material } => ({ material }));
  return {
    properties: { get: (object: object): unknown => kept.get(object) },
    renderLists: { get: (asked: Scene): { readonly opaque: readonly { readonly material: Material }[] } => ({ opaque: asked === scene ? opaque : [] }) },
  };
}

function seenBy(view: Matrix4, { position }: Lamp, x: number): number[] {
  position.set(x, 2, 3).applyMatrix4(view);
  return position.toArray();
}

void test('a dark lamp stays at one place however the camera moves, so three has nothing new to send', (): void => {
  const off: Lamp = lamp(0x000000);
  const scene: Scene = new Scene();
  assert.equal(quietLamps(drawing(scene, [off]), scene), 1);
  assert.deepEqual(seenBy(new Matrix4().makeTranslation(4, 0, 0), off, 1), [0, 0, 0]);
  assert.deepEqual(seenBy(new Matrix4().makeTranslation(9, 1, 0), off, 5), [0, 0, 0]);
});

void test('a lamp that is lit stands exactly where it did, and one that lights up does from its first frame', (): void => {
  const flash: Lamp = lamp(0x000000);
  const fire: Lamp = lamp(0xffaa55);
  const scene: Scene = new Scene();
  quietLamps(drawing(scene, [flash, fire]), scene);
  const view: Matrix4 = new Matrix4().makeRotationY(0.7).setPosition(4, -1, 2);
  const plain: number[] = new Vector3(1, 2, 3).applyMatrix4(view).toArray();
  assert.deepEqual(seenBy(view, fire, 1), plain);
  assert.deepEqual(seenBy(view, flash, 1), [0, 0, 0]);
  flash.color.setRGB(0, 0, 0.001);
  assert.deepEqual(seenBy(view, flash, 1), plain);
  flash.color.setRGB(0, 0, 0);
  assert.deepEqual(seenBy(view, flash, 1), [0, 0, 0]);
});

void test('a lamp is taken once, and one that joins later is taken when it does', (): void => {
  const first: Lamp = lamp(0x000000);
  const lamps: Lamp[] = [first];
  const scene: Scene = new Scene();
  const renderer: LampRenderer = drawing(scene, lamps);
  assert.equal(quietLamps(renderer, scene), 1);
  assert.equal(quietLamps(renderer, scene), 0);
  lamps.push(lamp(0x000000));
  assert.equal(quietLamps(renderer, scene), 1);
});

void test('a scene with nothing lit drawn in it is left alone', (): void => {
  const scene: Scene = new Scene();
  assert.equal(quietLamps(drawing(scene, []), scene), 0);
  assert.equal(quietLamps(drawing(scene, [lamp(0)]), new Scene()), 0);
});

void test('three still places a lamp through applyMatrix4 after its colour is set, keeps one record per lamp, and sends only what changed', (): void => {
  const lights: string = threeSource('renderers', 'webgl', 'WebGLLights.js');
  assert.deepEqual(missingLines(threeFunction(lights, 'function setup('), ['const uniforms = cache.get( light );', 'uniforms.color.copy( light.color ).multiplyScalar( light.intensity );', 'state.point[ pointLength ] = uniforms;']), []);
  assert.deepEqual(missingLines(threeFunction(lights, 'function setupView('), ['const uniforms = state.point[ pointLength ];', 'uniforms.position.applyMatrix4( viewMatrix );']), []);
  const renderer: string = threeSource('renderers', 'WebGLRenderer.js');
  assert.deepEqual(missingLines(renderer, ['uniforms.pointLights.value = lights.state.point;', '_this.properties = properties;', '_this.renderLists = renderLists;']), []);
  assert.ok(renderer.indexOf('currentRenderState.setupLights();') < renderer.indexOf('currentRenderState.setupLightsView( camera );'));
  assert.ok(threeSource('renderers', 'webgl', 'WebGLUniforms.js').includes('if ( cache[ 0 ] !== v.x || cache[ 1 ] !== v.y || cache[ 2 ] !== v.z ) {\n\n\t\t\tgl.uniform3f( this.addr, v.x, v.y, v.z );'), 'three no longer skips a place it has already sent');
});
