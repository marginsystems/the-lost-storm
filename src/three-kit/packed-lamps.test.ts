import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IUniform } from 'three';
import { MeshStandardMaterial, PerspectiveCamera, PointLight, ShaderChunk, ShaderLib } from 'three';
import { WebGLLights } from 'three/src/renderers/webgl/WebGLLights.js';
import { must } from '../../test/support.ts';
import { missingLines, threeFunction, threeSource } from '../../test/three-source-support.ts';
import { installDarkLightSkip, skipDarkLights } from './dark-lights.ts';
import { installLitLampsFirst, LIT_LAMPS, stopAtDarkLamp } from './lit-lamps-first.ts';
import type { LampShader } from './packed-lamps.ts';
import { declareRows, installPackedLamps, PACKED_LAMPS, packedRows, packLamps, readRows, withPackedLamps } from './packed-lamps.ts';
import { installPointLightLoop, loopPointLights } from './point-light-loop.ts';

const LOOPED: string = stopAtDarkLamp(loopPointLights(skipDarkLights(threeSource('renderers', 'shaders', 'ShaderChunk', 'lights_fragment_begin.glsl.js'))));
const DECLARED: string = threeSource('renderers', 'shaders', 'ShaderChunk', 'lights_pars_begin.glsl.js');

installDarkLightSkip();
installPointLightLoop();
installLitLampsFirst();
installPackedLamps();

function lamp(x: number, red: number, intensity: number, reach: number): PointLight {
  const light: PointLight = new PointLight(0xffffff, intensity, reach, 1.5);
  light.color.setRGB(red, 0.25, 0);
  light.position.set(x, 2, 0);
  light.updateMatrixWorld();
  return light;
}

function seenBy(lamps: PointLight[], cameraX: number): readonly unknown[] {
  const lights: WebGLLights = new WebGLLights({ has: (): boolean => false, get: (): null => null, init: (): void => undefined });
  const camera: PerspectiveCamera = new PerspectiveCamera();
  camera.position.set(cameraX, 0, 5);
  camera.updateMatrixWorld();
  lights.setup(lamps);
  lights.setupView(lamps, camera);
  return lights.state.point;
}

function standard(lamps: readonly unknown[]): LampShader {
  return { fragmentShader: ShaderLib.standard.fragmentShader, uniforms: { pointLights: { value: lamps } } };
}

void test('only the lamps that are lit are sent, each as its colour and falloff and then its place and reach as the camera sees it', (): void => {
  const rows: Float32Array = packedRows(seenBy([lamp(1, 0.5, 2, 8), lamp(3, 0.5, 0, 9), lamp(4, 0.75, 1, 12)], 1));
  assert.deepEqual([...rows], [1, 0.5, 0, 1.5, 0, 2, -5, 8, 0.75, 0.25, 0, 1.5, 3, 2, -5, 12, 0, 0, 0, PACKED_LAMPS.end]);
});

void test('the list ends with a row that stops the loop, and a full list needs none', (): void => {
  assert.deepEqual([...packedRows([])], [0, 0, 0, PACKED_LAMPS.end]);
  assert.deepEqual([...packedRows(undefined)], [0, 0, 0, PACKED_LAMPS.end]);
  assert.deepEqual([...packedRows(seenBy([lamp(1, 0.5, 0, 8), lamp(2, 0.5, 0, 8)], 0))], [0, 0, 0, PACKED_LAMPS.end]);
  assert.equal(packedRows(seenBy([lamp(1, 0.5, 1, 8), lamp(2, 0.5, 1, 8)], 0)).length, 16);
});

void test('the first number is always a real one, which three needs to send the list as it is', (): void => {
  const nowhere: PointLight = lamp(Number.NaN, 0.5, 1, 8);
  assert.equal(packedRows(seenBy([nowhere, lamp(2, 0.5, 0, 8)], 0))[0], 0.5);
});

void test('a material that takes the packed list gets it once, always from the lamps three sorted last, and only when three sends its lamps', (): void => {
  const shader: LampShader = standard(seenBy([lamp(1, 0.5, 2, 8), lamp(3, 0.5, 0, 9)], 1));
  packLamps(shader);
  packLamps(shader);
  assert.equal(shader.fragmentShader, `#define ${PACKED_LAMPS.define}\n${ShaderLib.standard.fragmentShader}`);
  const sent: IUniform = must(shader.uniforms[PACKED_LAMPS.rows], 'the packed rows');
  const lamps: IUniform = must(shader.uniforms['pointLights'], 'the lamps');
  assert.equal(packedRows(lamps.value).length, 12);
  lamps.value = seenBy([lamp(1, 0.5, 2, 8), lamp(3, 0.5, 1, 9), lamp(3, 0.5, 0, 9)], 1);
  assert.equal(Reflect.get(Object(sent.value), 'length'), 20);
  assert.equal(Reflect.get(sent, 'needsUpdate'), true);
  Reflect.set(lamps, 'needsUpdate', false);
  assert.equal(Reflect.get(sent, 'needsUpdate'), false);
  Reflect.set(lamps, 'needsUpdate', true);
  assert.equal(Reflect.get(sent, 'needsUpdate'), true);
});

void test('a shader that is sent no lamps is left as it was', (): void => {
  const plain: LampShader = { fragmentShader: 'void main() {}', uniforms: {} };
  packLamps(plain);
  assert.equal(plain.fragmentShader, 'void main() {}');
  assert.deepEqual(Object.keys(plain.uniforms), []);
});

void test('a material asks for the list after everything it already does to its shader, once, and shares its program as before', (): void => {
  const material: MeshStandardMaterial = new MeshStandardMaterial();
  const heard: string[] = [];
  material.onBeforeCompile = ({ fragmentShader }: LampShader): void => void heard.push(fragmentShader.slice(0, PACKED_LAMPS.define.length + 8));
  const key: string = material.customProgramCacheKey();
  assert.equal(withPackedLamps(withPackedLamps(material)), material);
  assert.equal(material.customProgramCacheKey(), key);
  const shader: LampShader = standard(seenBy([lamp(1, 0.5, 2, 8)], 0));
  const compile: unknown = Reflect.get(material, 'onBeforeCompile');
  assert.ok(typeof compile === 'function');
  Reflect.apply(compile, material, [shader, null]);
  assert.equal(heard.length, 1);
  assert.ok(!heard.some((text: string): boolean => text.includes(PACKED_LAMPS.define)));
  assert.equal(shader.fragmentShader.split(`#define ${PACKED_LAMPS.define}\n`).length, 2);
});

void test('the lights chunks read the packed list where a material asks for it and three own list everywhere else', (): void => {
  const read: string = readRows(LOOPED);
  assert.equal(read.replace(PACKED_LAMPS.read, LIT_LAMPS.stop), LOOPED);
  assert.equal(readRows(read), read);
  assert.throws((): string => readRows('void main() {}'), /Stop the lamp loop/);
  const declared: string = declareRows(DECLARED);
  assert.equal(declared.replace(PACKED_LAMPS.declared, PACKED_LAMPS.listed), DECLARED);
  assert.equal(declareRows(declared), declared);
  assert.throws((): string => declareRows('void main() {}'), /no list of lamps/);
  assert.deepEqual(missingLines(ShaderChunk.lights_fragment_begin, [PACKED_LAMPS.read]), []);
  assert.deepEqual(missingLines(ShaderChunk.lights_pars_begin, [PACKED_LAMPS.declared]), []);
});

void test('both rows of a lamp are read at once, before the loop asks whether the list has ended', (): void => {
  const { read, rows }: typeof PACKED_LAMPS = PACKED_LAMPS;
  const order: readonly number[] = [`${rows}[ 2 * i ]`, `${rows}[ 2 * i + 1 ]`, 'break;'].map((word: string): number => read.indexOf(word));
  assert.ok(order.every((at: number): boolean => at > 0));
  assert.deepEqual(order, order.toSorted((a: number, b: number): number => a - b));
  const lamps: readonly unknown[] = seenBy([lamp(1, 0.5, 1, 8), lamp(2, 0.5, 1, 8), lamp(3, 0.5, 0, 8)], 0);
  assert.ok(packedRows(lamps).length / 4 < 2 * lamps.length);
});

void test('three still keeps four values per lamp, writes the number of lamps into the text, and sends a flat list as it stands', (): void => {
  assert.match(DECLARED, /struct PointLight \{\s+vec3 position;\s+vec3 color;\s+float distance;\s+float decay;\s+\};/);
  assert.deepEqual(missingLines(threeSource('renderers', 'webgl', 'WebGLProgram.js'), ['.replace( /NUM_POINT_LIGHTS/g, parameters.numPointLights )']), []);
  const uniforms: string = threeSource('renderers', 'webgl', 'WebGLUniforms.js');
  assert.deepEqual(missingLines(threeFunction(uniforms, 'function flatten('), ['const firstElem = array[ 0 ];', 'if ( firstElem <= 0 || firstElem > 0 ) return array;']), []);
  assert.deepEqual(missingLines(threeFunction(uniforms, 'function setValueV4fArray('), ['const data = flatten( v, this.size, 4 );', 'gl.uniform4fv( this.addr, data );']), []);
  assert.deepEqual(missingLines(uniforms, ['if ( v.needsUpdate !== false ) {', 'u.setValue( gl, v.value, textures );']), []);
  const renderer: string = threeSource('renderers', 'WebGLRenderer.js');
  assert.deepEqual(missingLines(renderer, ['uniforms.pointLights.value = lights.state.point;', 'uniforms.pointLights.needsUpdate = value;', 'markUniformsLightsNeedsUpdate( m_uniforms, refreshLights );']), []);
});
