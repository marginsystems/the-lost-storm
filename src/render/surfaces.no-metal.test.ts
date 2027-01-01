import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Material, WebGLProgramParametersWithUniforms } from 'three';
import { MeshStandardMaterial, ShaderLib, Texture, UniformsUtils } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { NO_METAL } from '../three-kit/no-metal.ts';
import { PACKED_LAMPS } from '../three-kit/packed-lamps.ts';
import { createFloorMaterial } from './floor-material.ts';
import type { PropDressing } from './surfaces.ts';
import { carryLook, dressedProp } from './surfaces.ts';

type Compiled = Pick<WebGLProgramParametersWithUniforms, 'vertexShader' | 'fragmentShader' | 'uniforms'>;

const content: Content = loadContent();
const DRESSING: PropDressing = { wet: 0.55, ground: 0 };

function compiled(material: Material): Compiled {
  const shader: Compiled = { vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader, uniforms: UniformsUtils.clone(ShaderLib.standard.uniforms) };
  const compile: unknown = Reflect.get(material, 'onBeforeCompile');
  assert.ok(typeof compile === 'function');
  Reflect.apply(compile, material, [shader, null]);
  return shader;
}

function fixed(material: Material): boolean {
  return compiled(material).fragmentShader.includes(NO_METAL.fixed);
}

function floor(): Material {
  return createFloorMaterial({ layers: [], fringes: [], blends: [], fringeOrder: [], blendOrder: [], wet: 0.55, tiled: false }).material;
}

function painted(paint: MeshStandardMaterial): MeshStandardMaterial {
  const made: Material = dressedProp(content, {}, paint, DRESSING);
  assert.ok(made instanceof MeshStandardMaterial);
  return made;
}

void test('a floor, and a prop whose own paint has settled on no metal, are drawn as things without metal', (): void => {
  assert.equal(fixed(floor()), true);
  assert.equal(fixed(painted(new MeshStandardMaterial({ metalness: 0.2, metalnessMap: new Texture() }))), true);
  assert.equal(fixed(painted(new MeshStandardMaterial({ metalness: 0.9 }))), false);
});

void test('a copy that takes over the look of a prop is told as well', (): void => {
  const look: MeshStandardMaterial = painted(new MeshStandardMaterial({ metalness: 0 }));
  assert.equal(fixed(carryLook(look, look.clone())), true);
});

void test('floors and props take their lamps as the packed list, once', (): void => {
  for (const material of [floor(), painted(new MeshStandardMaterial({ metalness: 0 })), painted(new MeshStandardMaterial({ metalness: 0.9 }))]) {
    const { fragmentShader, uniforms }: Compiled = compiled(material);
    assert.equal(fragmentShader.split(`#define ${PACKED_LAMPS.define}\n`).length, 2, material.name);
    assert.notEqual(uniforms[PACKED_LAMPS.rows], undefined, material.name);
  }
});
