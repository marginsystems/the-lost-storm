import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IUniform } from 'three';
import { MeshStandardMaterial, ShaderLib } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, PropDef, SurfaceDef } from '../../sim/content/types.ts';
import type { PatchShader } from './ground-patch.ts';
import { GROUND_PATCH, groundPatchMaterial, liesAsFilm, patchGloss, patchGroundPatchShader } from './ground-patch.ts';
import { patchPropShader } from './prop-surface.ts';
import { GLOW_CLOCK } from './surface-glow.ts';

function patchedShader(gloss: number): PatchShader {
  const uniforms: Record<string, IUniform> = {};
  const shader: PatchShader = { vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader, uniforms };
  patchPropShader(shader, { tileMetres: 2, wet: 0.5, ground: 0 });
  patchGroundPatchShader(shader, gloss);
  return shader;
}

void test('water lies over the floor as a film, and every other patch stays solid', () => {
  const water: MeshStandardMaterial = groundPatchMaterial(new MeshStandardMaterial(), { roughness: 0.06 });
  assert.deepEqual([water.transparent, water.alphaToCoverage, water.depthWrite], [true, false, false]);
  const ash: MeshStandardMaterial = groundPatchMaterial(new MeshStandardMaterial(), { roughness: 1 });
  assert.deepEqual([ash.transparent, ash.alphaToCoverage, ash.depthWrite], [false, true, true]);
  assert.notEqual(water.customProgramCacheKey(), ash.customProgramCacheKey());
});

void test('the floor shows through water, most of all at its edge, and the light on it stays whole', () => {
  const covers: readonly number[] = [0, GROUND_PATCH.filmEdge, GROUND_PATCH.filmDeep, 1];
  assert.deepEqual([...new Set(covers)].toSorted((a: number, b: number): number => a - b), covers);
  const water: string = patchedShader(0.94).fragmentShader;
  assert.ok(water.indexOf('float patchCover') < water.indexOf('diffuseColor.a = patchCover * mix('));
  assert.ok(water.indexOf('vec3 totalSpecular') < water.indexOf('outgoingLight += totalSpecular'));
  assert.ok(water.indexOf('outgoingLight += totalSpecular') < water.indexOf('#include <opaque_fragment>'));
});

void test('water moves with the clock of the floor and a dry patch has no such code', () => {
  const water: PatchShader = patchedShader(0.94);
  assert.equal(water.uniforms['uPatchTime'], GLOW_CLOCK);
  assert.match(water.fragmentShader, /filmSlope\( vPropWorld\.xz \)/);
  assert.doesNotMatch(patchedShader(0).fragmentShader, /filmSlope|outgoingLight \+= totalSpecular/);
});

void test('the only patches in the game that lie as a film are its puddles', () => {
  const content: Content = loadContent();
  const films: string[] = [...content.props.values()]
    .filter((def: PropDef): boolean => def.groundPatch === true)
    .flatMap((def: PropDef): string[] => Object.values(def.surfaces))
    .filter((id: string): boolean => {
      const surface: SurfaceDef | undefined = content.surfaces.get(id);
      return surface !== undefined && liesAsFilm(patchGloss(surface));
    });
  assert.deepEqual([...new Set(films)], ['cave_puddle']);
});
