import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferGeometry, Group, Mesh, MeshStandardMaterial, ShaderLib, Texture } from 'three';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { ceilingShader, createMageAppearance, HAIR_FILL, hairFill, MAGE_LIGHT } from './mage-appearance.ts';

const LOBBY_SKY: number = 0.04;
const ZONE_SKY: number = 0.3;

function fragmentOf(name: string): string {
  const material: MeshStandardMaterial = new MeshStandardMaterial({ name, map: new Texture() });
  createMageAppearance(new Group().add(new Mesh(new BufferGeometry(), material)));
  const shader = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
  const compile: unknown = Reflect.get(material, 'onBeforeCompile');
  assert.ok(typeof compile === 'function');
  Reflect.apply(compile, material, [shader, {}]);
  return shader.fragmentShader;
}

void test('hair that no lamp reaches is lifted, and lifted less as a lamp comes round', (): void => {
  assert.ok(hairFill(0, LOBBY_SKY) > 2);
  let last: number = Infinity;
  for (let struck: number = 0; struck <= MAGE_LIGHT.hairFillTo; struck += 0.01) {
    const gain: number = hairFill(struck, LOBBY_SKY);
    assert.ok(gain <= last && gain >= 1, `${struck}`);
    last = gain;
  }
  assert.equal(hairFill(MAGE_LIGHT.hairFillTo, LOBBY_SKY), 1);
});

void test('hair never glows: a zone with its own light keeps it, and the dark is lifted only so far', (): void => {
  assert.equal(hairFill(0, ZONE_SKY), 1);
  assert.equal(hairFill(0, 0), MAGE_LIGHT.hairFill);
  for (let around: number = 0; around < MAGE_LIGHT.hairFloor; around += 0.01) assert.ok(around * hairFill(0, around) <= MAGE_LIGHT.hairFloor + 1e-9, `${around}`);
});

void test('only the hair is filled, once, before its light is held', (): void => {
  const hair: string = fragmentOf('hair');
  assert.equal(hair.split(HAIR_FILL).length, 2);
  assert.ok(hair.indexOf(HAIR_FILL) < hair.indexOf(ceilingShader(MAGE_LIGHT.hair)));
  for (const name of ['skin', 'outfit', 'eyes']) assert.equal(fragmentOf(name).includes(HAIR_FILL), false, name);
  assert.deepEqual(unsafeGlsl(HAIR_FILL), []);
});
