import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferGeometry, Group, Mesh, MeshStandardMaterial, ShaderLib, Texture } from 'three';
import { BOUNCE_THREE } from '../three-kit/bounce-light/three-adapter.ts';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { ceilingLight, ceilingShader, createMageAppearance, MAGE_LIGHT, TRIM_CEILING } from './mage-appearance.ts';

const CEILINGS = [MAGE_LIGHT.hair, MAGE_LIGHT.skin, MAGE_LIGHT.trim] as const;

function fragmentOf(name: string, map: Texture | null = new Texture()): string {
  const material: MeshStandardMaterial = new MeshStandardMaterial({ name, map });
  createMageAppearance(new Group().add(new Mesh(new BufferGeometry(), material)));
  const shader = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
  const compile: unknown = Reflect.get(material, 'onBeforeCompile');
  assert.ok(typeof compile === 'function');
  Reflect.apply(compile, material, [shader, {}]);
  return shader.fragmentShader;
}

void test('light below the knee reaches the Mage unchanged', (): void => {
  for (const ceiling of CEILINGS) {
    for (const received of [0, ceiling.knee / 2, ceiling.knee]) assert.equal(ceilingLight(received, ceiling), received);
  }
});

void test('more light always looks brighter on the Mage and never passes the ceiling', (): void => {
  for (const ceiling of CEILINGS) {
    let last: number = 0;
    for (let received = 0.02; received <= 2; received += 0.02) {
      const held: number = ceilingLight(received, ceiling);
      assert.ok(held > last, `${received}`);
      assert.ok(held < ceiling.most, `${received}`);
      last = held;
    }
  }
});

void test('the ceiling bends in without a step at the knee', (): void => {
  for (const ceiling of CEILINGS) {
    const step: number = 0.0001;
    const slope: number = (ceilingLight(ceiling.knee + step, ceiling) - ceiling.knee) / step;
    assert.ok(Math.abs(slope - 1) < 0.01, `${slope}`);
  }
});

void test('the hair and the skin programs each hold their own ceiling, once', (): void => {
  for (const [name, ceiling] of [['hair', MAGE_LIGHT.hair], ['skin', MAGE_LIGHT.skin]] as const) {
    assert.equal(fragmentOf(name).split(ceilingShader(ceiling)).length, 2, name);
  }
  for (const name of ['outfit', 'eyes']) {
    for (const ceiling of CEILINGS) assert.equal(fragmentOf(name).includes(ceilingShader(ceiling)), false, name);
  }
});

void test('the bright trim on her outfit holds its light once, and the dark cloth keeps all of it', (): void => {
  const fragment: string = fragmentOf('outfit');
  assert.equal(fragment.split(TRIM_CEILING).length, 2);
  assert.ok(fragment.indexOf(TRIM_CEILING) > fragment.indexOf('#include <aomap_fragment>'));
  assert.ok(fragment.indexOf(TRIM_CEILING) < fragment.indexOf(BOUNCE_THREE.fragmentTotalDiffuse));
  assert.match(TRIM_CEILING, /held = mix\( 1\.0, held, smoothstep\( 0\.16, 0\.42, dot\( diffuseColor\.rgb/);
  assert.deepEqual(unsafeGlsl(TRIM_CEILING), []);
});

void test('bare skin with no texture, as on her legs, has the same ceiling as her face', (): void => {
  const fragment: string = fragmentOf('skin', null);
  assert.equal(fragment.split(ceilingShader(MAGE_LIGHT.skin)).length, 2);
  assert.equal(fragment.includes('vMageRest'), false);
});

void test('the ceiling holds the whole of the light: it sits right before the total, after the bounced light', (): void => {
  for (const [name, map, ceiling] of [['hair', new Texture(), MAGE_LIGHT.hair], ['skin', new Texture(), MAGE_LIGHT.skin], ['skin', null, MAGE_LIGHT.skin]] as const) {
    const fragment: string = fragmentOf(name, map);
    const at: number = fragment.indexOf(ceilingShader(ceiling));
    assert.ok(at > fragment.indexOf('#include <aomap_fragment>'), name);
    assert.ok(at < fragment.indexOf(BOUNCE_THREE.fragmentTotalDiffuse), name);
    assert.equal(fragment.split(BOUNCE_THREE.fragmentTotalDiffuse).length, 2, name);
  }
});

void test('the hair light is held before the sheen reads it', (): void => {
  const fragment: string = fragmentOf('hair');
  assert.ok(fragment.indexOf(ceilingShader(MAGE_LIGHT.hair)) < fragment.indexOf('float sceneLit'));
});

void test('the ceiling GLSL is safe on a black surface', (): void => {
  for (const ceiling of CEILINGS) {
    assert.deepEqual(unsafeGlsl(ceilingShader(ceiling)), []);
    assert.match(ceilingShader(ceiling), /max\( 0\.0001/);
  }
});
