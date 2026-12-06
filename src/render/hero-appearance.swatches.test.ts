import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MeshStandardMaterial, ShaderLib, Vector4 } from 'three';
import { DEFAULT_APPEARANCE } from '../../sim/appearance.ts';
import { createAppearanceMaterials, type AppearanceShader } from './hero-appearance.ts';

void test('the added swatches tint skin, either hair material, brows and the iris', (): void => {
  const materials: readonly MeshStandardMaterial[] = ['skin', 'MI_Hair_1', 'MI_Hair_2', 'brows'].map((name: string): MeshStandardMaterial =>
    new MeshStandardMaterial({ name, color: '#a28261' }));
  const appearance = createAppearanceMaterials();
  for (const material of materials) appearance.add(material, 'hair');
  const beard: MeshStandardMaterial = new MeshStandardMaterial({ name: 'MI_Hair_1', color: '#a28261' });
  appearance.add(beard, 'beard');
  const shader: AppearanceShader = { uniforms: {}, fragmentShader: ShaderLib.standard.fragmentShader };
  appearance.bindEyes(shader);
  const iris: unknown = shader.uniforms['uHeroIris']?.value;
  assert.ok(iris instanceof Vector4);

  appearance.set({ ...DEFAULT_APPEARANCE, skinTone: 4, hairColor: 4, eyeColor: 4 });
  const first: readonly string[] = materials.map((material: MeshStandardMaterial): string => material.color.getHexString());
  const firstIris: Vector4 = iris.clone();
  assert.ok(first.every((color: string): boolean => color !== 'a28261'));
  assert.equal(beard.color.getHexString(), first[1]);
  assert.equal(firstIris.w, 1);

  appearance.set({ ...DEFAULT_APPEARANCE, skinTone: 5, hairColor: 5, eyeColor: 5 });
  assert.ok(materials.every((material: MeshStandardMaterial, index: number): boolean => material.color.getHexString() !== first[index]));
  assert.ok(!iris.equals(firstIris));
  assert.equal(iris.w, 1);

  appearance.set(DEFAULT_APPEARANCE);
  assert.ok(materials.every((material: MeshStandardMaterial): boolean => material.color.getHexString() === 'a28261'));
  assert.equal(beard.color.getHexString(), 'a28261');
  assert.equal(iris.w, 0);
});
