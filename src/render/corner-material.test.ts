import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MeshStandardMaterial } from 'three';
import { DoubleSide, ShaderLib } from 'three';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { ARMOUR_LINE } from './armour-finish.ts';
import type { CornerShader } from './corner-material.ts';
import { CORNER_MATERIAL, CORNER_SOURCE, patchCornerShader, wearCorners } from './corner-material.ts';
import { CORNER_PAINT, cornerWork, emptyCorners } from './corner-paint.ts';
import { PICTURES } from './corner-picture.ts';

const { vertexShader, fragmentShader }: CornerShader = ShaderLib.physical;

function patched(frontSkin: boolean, fragment: string = fragmentShader): CornerShader {
  const shader: CornerShader = { vertexShader, fragmentShader: fragment };
  patchCornerShader(shader, frontSkin);
  return shader;
}

void test('three.js still has every place the colours on the corners are laid into', (): void => {
  assert.ok(vertexShader.includes('void main() {'));
  for (const place of ['void main() {', '#include <color_fragment>', '#include <metalnessmap_fragment>', '#include <normal_fragment_maps>', '#include <clearcoat_normal_fragment_begin>', '#include <aomap_fragment>']) assert.equal(fragmentShader.split(place).length, 2, place);
  const order: readonly number[] = ['#include <color_fragment>', '#include <roughnessmap_fragment>', '#include <metalnessmap_fragment>', '#include <normal_fragment_maps>', '#include <clearcoat_normal_fragment_begin>', '#include <lights_physical_fragment>', '#include <aomap_fragment>'].map((place: string): number => fragmentShader.indexOf(place));
  assert.deepEqual(order, order.toSorted((a: number, b: number): number => a - b));
});

void test('every value painted on the corners reaches the shader, and nothing the shader asks for is missing', (): void => {
  const { vertexShader: vertex, fragmentShader: fragment } = patched(false);
  for (const name of ['tone', 'finish', 'edging', 'seam']) {
    assert.ok(vertex.includes(`attribute ${name === 'seam' ? 'float' : 'vec4'} ${name};`));
    const carried: string = `v${name.charAt(0).toUpperCase()}${name.slice(1)}`;
    assert.ok(vertex.includes(`${carried} = ${name};`));
    assert.ok(fragment.split(carried).length > 2, carried);
  }
  const shape = cornerWork([], PICTURES).next();
  assert.equal(shape.done, true);
  assert.deepEqual(Object.keys(emptyCorners().attributes).toSorted(), ['edging', 'finish', 'normal', 'position', 'seam', 'skinIndex', 'skinWeight', 'tone']);
  assert.deepEqual(unsafeGlsl(fragment), unsafeGlsl(fragmentShader));
  assert.equal(fragment.split(ARMOUR_LINE).length, 2);
});

void test('a ghost keeps only the front of its skin, and its eyes are told by the corner', (): void => {
  const ghost: string = fragmentShader.replace('void main() {', 'uniform float uGhostEye;\nvoid main() {');
  const front: string = patched(true, ghost).fragmentShader;
  assert.ok(front.includes('! gl_FrontFacing ) diffuseColor.a = 0.0;'));
  assert.ok(front.includes(`#define uGhostEye step( ${CORNER_MATERIAL.eyeFrom}, vTone.a )`));
  assert.ok(CORNER_PAINT.worn / CORNER_PAINT.byte > CORNER_MATERIAL.wornFrom && CORNER_PAINT.worn / CORNER_PAINT.byte < CORNER_MATERIAL.eyeFrom);
  assert.ok(!front.includes('uniform float uGhostEye;'));
  assert.ok(!patched(false, ghost).fragmentShader.includes('! gl_FrontFacing ) diffuseColor.a = 0.0;'));
});

void test('a material keeps what it already does and gets a program of its own', (): void => {
  const calls: string[] = [];
  const material: MeshStandardMaterial = CORNER_SOURCE.clone();
  material.onBeforeCompile = (): void => void calls.push('own');
  material.customProgramCacheKey = (): string => 'own';
  wearCorners(material, false);
  const front: MeshStandardMaterial = CORNER_SOURCE.clone();
  front.customProgramCacheKey = (): string => 'own';
  wearCorners(front, true);
  assert.ok(material.customProgramCacheKey().startsWith('own') && material.customProgramCacheKey().includes(CORNER_MATERIAL.programKey));
  assert.notEqual(material.customProgramCacheKey(), front.customProgramCacheKey());
  assert.equal(material.side, DoubleSide);
  const shader: CornerShader = { vertexShader, fragmentShader };
  const compile: unknown = Reflect.get(material, 'onBeforeCompile');
  if (typeof compile !== 'function') throw new TypeError('missing onBeforeCompile');
  Reflect.apply(compile, material, [shader, null]);
  assert.deepEqual(calls, ['own']);
  assert.ok(shader.fragmentShader.includes('vTone.rgb * vTone.rgb'));
});
