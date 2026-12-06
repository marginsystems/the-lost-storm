import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MeshStandardMaterial, ShaderLib, Texture, Vector4 } from 'three';
import { APPEARANCE_LIMITS, DEFAULT_APPEARANCE } from '../../sim/appearance.ts';
import { createAppearanceMaterials, EYE_SWATCHES, HAIR_SWATCHES, hasCustomIris, SKIN_SWATCHES, type AppearanceShader } from './hero-appearance.ts';

void test('appearance swatches match the accepted indices and restore a figure’s authored material colors', (): void => {
  assert.equal(SKIN_SWATCHES.length, APPEARANCE_LIMITS.skinTone + 1);
  assert.equal(HAIR_SWATCHES.length, APPEARANCE_LIMITS.hairColor + 1);
  assert.equal(EYE_SWATCHES.length, APPEARANCE_LIMITS.eyeColor + 1);
  const skin: MeshStandardMaterial = new MeshStandardMaterial({ name: 'skin', color: '#cfaa90' });
  const nativeSkin: MeshStandardMaterial = skin.clone();
  const hair: MeshStandardMaterial = new MeshStandardMaterial({ name: 'MI_Hair_2', color: '#4a3a30' });
  const nativeHair: MeshStandardMaterial = hair.clone();
  const neighboringCloth: MeshStandardMaterial = new MeshStandardMaterial({ name: 'MI_Ranger', color: '#ddccaa' });
  const actor = createAppearanceMaterials();
  actor.add(skin);
  actor.add(hair, 'hair');
  actor.add(neighboringCloth, 'chest');
  assert.ok(skin.color.equals(nativeSkin.color));
  assert.ok(hair.color.equals(nativeHair.color));
  actor.set({ ...DEFAULT_APPEARANCE, skinTone: 3, hairColor: 2 });
  assert.ok(skin.color.r < nativeSkin.color.r);
  assert.ok(hair.color.r > nativeHair.color.r);
  assert.equal(neighboringCloth.color.getHexString(), 'ddccaa');
  actor.set(DEFAULT_APPEARANCE);
  assert.ok(skin.color.equals(nativeSkin.color));
  assert.ok(hair.color.equals(nativeHair.color));
});

void test('iris color changes on controlled textured eyes and the original disables the recolor', (): void => {
  const eyes: MeshStandardMaterial = new MeshStandardMaterial({ name: 'MI_Eyes', map: new Texture() });
  const sclera: MeshStandardMaterial = new MeshStandardMaterial({ name: 'eyes' });
  assert.ok(hasCustomIris(eyes));
  assert.ok(!hasCustomIris(sclera));
  const shader: AppearanceShader = { uniforms: {}, fragmentShader: ShaderLib.standard.fragmentShader };
  const actor = createAppearanceMaterials();
  actor.bindEyes(shader);
  const iris: unknown = shader.uniforms['uHeroIris']?.value;
  assert.ok(iris instanceof Vector4);
  assert.match(shader.fragmentShader, /irisField \* irisInk \* uHeroIris\.w/);
  assert.equal(iris.w, 0);
  actor.set({ ...DEFAULT_APPEARANCE, eyeColor: 3 });
  assert.equal(iris.w, 1);
  assert.ok(iris.z > iris.x);
  actor.set(DEFAULT_APPEARANCE);
  assert.equal(iris.w, 0);
});
