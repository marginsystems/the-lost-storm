import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferGeometry, Group, Mesh, MeshStandardMaterial, ShaderLib, Texture } from 'three';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { must } from '../../test/support.ts';
import { NETTED_SKIN } from './bare-skin.ts';
import { ceilingShader, createMageAppearance, MAGE_LIGHT } from './mage-appearance.ts';
import { NET_SHADE } from './net-shade.ts';

function fragmentOf(name: string): string {
  const material: MeshStandardMaterial = new MeshStandardMaterial({ name, map: new Texture() });
  createMageAppearance(new Group().add(new Mesh(new BufferGeometry(), material)));
  const shader = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
  const compile: unknown = Reflect.get(material, 'onBeforeCompile');
  assert.ok(typeof compile === 'function');
  Reflect.apply(compile, material, [shader, {}]);
  return shader.fragmentShader;
}

void test('a net close enough to draw keeps its skin, and one too small to draw turns sheer without a step', (): void => {
  const fragment: string = fragmentOf(NETTED_SKIN);
  const [, from, to] = must(fragment.match(/float netLost = smoothstep\(([\d.]+), ([\d.]+), max\(netStep\.x, netStep\.y\)\);/), 'the fade of a far net');
  const [, left] = must(fragment.match(/\* ([\d.]+), netLost\);/), 'the skin left in a far net');
  const near: number = Number(from);
  const far: number = Number(to);
  assert.ok(near > 0.05, 'a net up close is darkened');
  assert.ok(far - near > 0.2, 'the net turns sheer in one step');
  assert.ok(far < 0.5, 'a mesh under two pixels wide is still drawn as skin');
  assert.ok(Number(left) < 0.7, 'a far net looks like bare skin');
});

void test('the net shader darkens after its texture is read, and holds the same light as her skin', (): void => {
  assert.ok(ShaderLib.physical.fragmentShader.includes(NET_SHADE.anchor), 'three.js no longer reads the map there');
  const fragment: string = fragmentOf(NETTED_SKIN);
  assert.equal(fragment.split('fwidth(vMapUv)').length, 2);
  assert.ok(fragment.indexOf('fwidth(vMapUv)') > fragment.indexOf(NET_SHADE.anchor));
  assert.equal(fragment.split(ceilingShader(MAGE_LIGHT.skin)).length, 2);
  assert.equal(fragmentOf('skin').includes('fwidth(vMapUv)'), false);
  const start: number = fragment.indexOf(NET_SHADE.anchor) + NET_SHADE.anchor.length;
  assert.deepEqual(unsafeGlsl(fragment.slice(start, fragment.indexOf('#include', start))), []);
});
