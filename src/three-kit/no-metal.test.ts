import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WebGLProgramParametersWithUniforms } from 'three';
import { MeshStandardMaterial, ShaderLib, Texture } from 'three';
import { missingLines, threeSource } from '../../test/three-source-support.ts';
import { hasNoMetal, NO_METAL, withoutMetal } from './no-metal.ts';

type Compiled = Pick<WebGLProgramParametersWithUniforms, 'vertexShader' | 'fragmentShader' | 'uniforms'>;

function compiled(material: MeshStandardMaterial): string {
  const shader: Compiled = { vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader, uniforms: {} };
  const compile: unknown = Reflect.get(material, 'onBeforeCompile');
  assert.ok(typeof compile === 'function');
  Reflect.apply(compile, material, [shader, null]);
  return shader.fragmentShader;
}

void test('a material with no metal is told so in its shader, and nothing else in it changes', (): void => {
  const stone: MeshStandardMaterial = withoutMetal(new MeshStandardMaterial({ metalness: 0 }));
  assert.equal(compiled(stone), ShaderLib.standard.fragmentShader.replace(NO_METAL.read, NO_METAL.fixed));
  assert.match(stone.customProgramCacheKey(), new RegExp(`\\|${NO_METAL.key}$`));
});

void test('metal, and a material whose picture says where the metal is, stay as they were', (): void => {
  for (const material of [new MeshStandardMaterial({ metalness: 0.4 }), new MeshStandardMaterial({ metalness: 0, metalnessMap: new Texture() })]) {
    const key: string = material.customProgramCacheKey();
    assert.equal(hasNoMetal(material), false);
    assert.equal(withoutMetal(material), material);
    assert.equal(compiled(material), ShaderLib.standard.fragmentShader);
    assert.equal(material.customProgramCacheKey(), key);
  }
});

void test('what the material already does to its shader is kept, and it is told only once', (): void => {
  const material: MeshStandardMaterial = new MeshStandardMaterial({ metalness: 0 });
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms): void => {
    shader.fragmentShader = `${shader.fragmentShader}\nvoid kept() {}`;
  };
  material.customProgramCacheKey = (): string => 'kept';
  withoutMetal(withoutMetal(material));
  assert.match(compiled(material), /const float metalness = 0\.0;[\s\S]*void kept\(\) \{\}/);
  assert.equal(material.customProgramCacheKey(), `kept|${NO_METAL.key}`);
});

void test('three still reads how metallic a surface is from one uniform and mixes its colours by it', (): void => {
  assert.equal(ShaderLib.standard.fragmentShader.split(NO_METAL.read).length, 2);
  assert.deepEqual(missingLines(threeSource('renderers', 'shaders', 'ShaderChunk', 'metalnessmap_fragment.glsl.js'), ['float metalnessFactor = metalness;']), []);
  assert.deepEqual(
    missingLines(threeSource('renderers', 'shaders', 'ShaderChunk', 'lights_physical_fragment.glsl.js'), [
      'material.diffuseContribution = diffuseColor.rgb * ( 1.0 - metalnessFactor );',
      'material.specularColorBlended = mix( material.specularColor, diffuseColor.rgb, metalnessFactor );',
    ]),
    [],
  );
});
