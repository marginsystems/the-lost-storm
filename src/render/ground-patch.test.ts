import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IUniform } from 'three';
import { BufferGeometry, Float32BufferAttribute, MeshStandardMaterial, ShaderLib } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, PropDef } from '../../sim/content/types.ts';
import type { FlatPoint, PatchForm, PatchShader } from './ground-patch.ts';
import { GROUND_PATCH, groundPatchMaterial, patchForm, patchGloss, patchGroundPatchShader, PATCH_UNIFORMS, setPatchSamples, withPatchShares } from './ground-patch.ts';
import { patchPropShader } from './prop-surface.ts';

const SQUARE: readonly FlatPoint[] = [{ x: 4, z: 4 }, { x: 8, z: 4 }, { x: 8, z: 8 }, { x: 4, z: 8 }, { x: 6, z: 6 }, { x: 7, z: 6 }];
const FAN: readonly number[] = [0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4];
const FLAT_MODELS: RegExp = /models\/cave\/(puddle|moss_bank)_/;

function propShader(): PatchShader {
  const uniforms: Record<string, IUniform> = {};
  const shader: PatchShader = { vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader, uniforms };
  patchPropShader(shader, { tileMetres: 2, wet: 0.5, ground: 0 });
  return shader;
}

void test('a patch counts from nothing at its outline to all of it in the middle', () => {
  const { shares }: PatchForm = patchForm(SQUARE, FAN);
  for (const corner of shares.slice(0, 4)) assert.ok(Math.abs(corner) < 1e-6, String(corner));
  assert.equal(shares[4], 1);
  assert.ok(Math.abs((shares[5] ?? 0) - 0.5) < 1e-6);
});

void test('a model with and without an index gets the same shares, and only once', () => {
  const listed: BufferGeometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(SQUARE.flatMap((point: FlatPoint): number[] => [point.x, 0, point.z]), 3));
  listed.setIndex([...FAN]);
  const loose: BufferGeometry = listed.toNonIndexed();
  withPatchShares(listed);
  withPatchShares(loose);
  const kept = listed.getAttribute(GROUND_PATCH.attribute);
  withPatchShares(listed);
  assert.equal(listed.getAttribute(GROUND_PATCH.attribute), kept);
  FAN.forEach((corner: number, at: number): void => assert.equal(loose.getAttribute(GROUND_PATCH.attribute).getX(at), kept.getX(corner)));
});

void test('the edge, the shine, the sky and the coverage reach the prop shader', () => {
  const shader: PatchShader = propShader();
  const before: PatchShader = { ...shader };
  patchGroundPatchShader(shader, 0.4);
  assert.notEqual(shader.vertexShader, before.vertexShader);
  assert.match(shader.fragmentShader, /patchCover/);
  assert.match(shader.fragmentShader, /1\.0 - uPatchGloss, uPatchGloss/);
  assert.match(shader.fragmentShader, /hemisphereLights\[ 0 \]\.skyColor \* uPatchGloss/);
  assert.ok(shader.fragmentShader.indexOf('vec4 propTexel') < shader.fragmentShader.indexOf('float patchBreak'));
  assert.ok(shader.fragmentShader.indexOf('landPolish') < shader.fragmentShader.indexOf('uPatchGloss * '));
  assert.equal(shader.uniforms['uPatchGloss']?.value, 0.4);
  assert.equal(shader.uniforms['uPatchCoverage'], PATCH_UNIFORMS.uPatchCoverage);
});

void test('a patch material has its own program and softens its edge with coverage', () => {
  const plain: MeshStandardMaterial = new MeshStandardMaterial();
  const key: string = plain.customProgramCacheKey();
  const patched: MeshStandardMaterial = groundPatchMaterial(plain, { roughness: 1 });
  assert.equal(patched.alphaToCoverage, true);
  assert.equal(patched.transparent, false);
  assert.notEqual(patched.customProgramCacheKey(), key);
});

void test('a screen drawn without samples cuts the edge sharp instead', () => {
  setPatchSamples(0);
  assert.equal(PATCH_UNIFORMS.uPatchCoverage.value, 0);
  setPatchSamples(4);
  assert.equal(PATCH_UNIFORMS.uPatchCoverage.value, 1);
});

void test('every flat bed of moss, water, ash or pebbles is a ground patch, and water shines', () => {
  const content: Content = loadContent();
  const beds: PropDef[] = [...content.props.values()].filter((def: PropDef): boolean => FLAT_MODELS.test(def.model));
  assert.ok(beds.length > 0);
  for (const def of beds) assert.equal(def.groundPatch, true, def.id);
  const water = content.surfaces.get('cave_puddle');
  const moss = content.surfaces.get('ground_moss');
  assert.ok(water !== undefined && moss !== undefined);
  assert.ok(patchGloss(water) > 0.9);
  assert.equal(patchGloss(moss), 0);
});
