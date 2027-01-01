import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IUniform } from 'three';
import { MeshStandardMaterial, PerspectiveCamera, ShaderLib, Vector3 } from 'three';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { BOUNCE_FRAGMENT_BODY } from '../three-kit/bounce-light/shader.ts';
import { patchBounceShader } from '../three-kit/bounce-light/three-adapter.ts';
import { LIT_PLACE, placeBounce } from './lit-place.ts';
import { patchZoneBounceMaterial, ZONE_BOUNCE_UNIFORMS } from './zone-bounce.ts';
import { patchZoneLightMaterial, ZONE_LIGHT_PLACE } from './zone-light-bake.ts';

interface LitShader {
  vertexShader: string;
  fragmentShader: string;
  uniforms: Record<string, IUniform>;
}

const LAST_LAMP: string = '#include <lights_fragment_end>';
const BOUNCE_PLACE: string = `vec3 vBounceWorld = ${LIT_PLACE};`;

function physical(): LitShader {
  return { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
}

function compiled(material: MeshStandardMaterial): LitShader {
  const compile: unknown = Reflect.get(material, 'onBeforeCompile');
  if (typeof compile !== 'function') throw new TypeError('missing onBeforeCompile');
  const shader: LitShader = physical();
  Reflect.apply(compile, material, [shader, null]);
  return shader;
}

void test('the place read back from the view is the point the camera looked at', (): void => {
  const axes: readonly number[] = [...LIT_PLACE.matchAll(/mat3\( viewMatrix \)\[ (\d) \]/g)].map((found: RegExpExecArray): number => Number(found[1]));
  assert.deepEqual(axes, [0, 1, 2]);
  assert.ok(LIT_PLACE.startsWith('cameraPosition - vec3('));
  assert.deepEqual(unsafeGlsl(ZONE_LIGHT_PLACE), []);
  const camera: PerspectiveCamera = new PerspectiveCamera();
  camera.position.set(118, 24, -63);
  camera.lookAt(101, 1.5, -80);
  camera.updateMatrixWorld();
  const point: Vector3 = new Vector3(97.25, 3.5, -84.75);
  const view: Vector3 = point.clone().applyMatrix4(camera.matrixWorldInverse).negate();
  const back: number[] = axes.map((axis: number): number => view.dot(new Vector3().setFromMatrixColumn(camera.matrixWorldInverse, axis)));
  assert.ok(camera.position.clone().sub(new Vector3().fromArray(back)).distanceTo(point) < 1e-9);
});

void test('bounce light finds its place after the lamps and leaves nothing to carry from the vertices', (): void => {
  const shader: LitShader = physical();
  patchBounceShader(shader, ZONE_BOUNCE_UNIFORMS);
  placeBounce(shader);
  assert.equal(shader.vertexShader.replaceAll(/\s+/g, ' '), ShaderLib.physical.vertexShader.replaceAll(/\s+/g, ' '));
  assert.doesNotMatch(shader.fragmentShader, /varying vec3 vBounceWorld/);
  assert.ok(shader.fragmentShader.includes(`${BOUNCE_PLACE}\n${BOUNCE_FRAGMENT_BODY}`));
  assert.ok(shader.fragmentShader.indexOf(BOUNCE_PLACE) > shader.fragmentShader.indexOf(LAST_LAMP));
  const once: string = shader.fragmentShader;
  placeBounce(shader);
  assert.equal(shader.fragmentShader, once);
});

void test('a shader without bounce light is refused', (): void => {
  assert.throws((): void => placeBounce(physical()), /no bounce light/);
});

void test('a surface with bounce and baked light carries no place at all, and one with bounce light alone finds its own', (): void => {
  const prop: LitShader = compiled(patchZoneBounceMaterial(patchZoneBounceMaterial(new MeshStandardMaterial())));
  assert.equal(prop.fragmentShader.split(LIT_PLACE).length, 2);
  const ground: LitShader = compiled(patchZoneLightMaterial(patchZoneBounceMaterial(new MeshStandardMaterial())));
  for (const shader of [prop, ground]) {
    assert.doesNotMatch(shader.vertexShader + shader.fragmentShader, /varying vec3 v(Bounce|ZoneLight)World/);
    assert.ok(shader.fragmentShader.includes(BOUNCE_PLACE));
  }
  assert.ok(ground.fragmentShader.indexOf(BOUNCE_PLACE) < ground.fragmentShader.indexOf(ZONE_LIGHT_PLACE));
});
