import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IUniform } from 'three';
import { MeshStandardMaterial, ShaderLib } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import type { Content, PropDef, SurfaceDef } from '../../sim/content/types.ts';
import type { FlatPoint, PatchForm, PatchShader } from './ground-patch.ts';
import { FILM_EDGE, FILM_HEAD, FILM_SHINE, FILM_TILT, GROUND_FILM, liesAsFilm } from './ground-film.ts';
import { groundPatchMaterial, patchForm, patchGloss, patchGroundPatchShader } from './ground-patch.ts';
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

void test('the floor shows through water, a damp band runs round it, and the light on it stays whole', () => {
  const covers: readonly number[] = [0, GROUND_FILM.dampShare, GROUND_FILM.shallow, GROUND_FILM.deep, 1];
  assert.deepEqual([...new Set(covers)].toSorted((a: number, b: number): number => a - b), covers);
  const water: string = patchedShader(0.94).fragmentShader;
  const order: readonly number[] = ['float filmShape', 'float patchCover', 'diffuseColor.a = max( filmDamp', 'vec2 patchSlope', 'vec3 totalSpecular', 'vec3 filmMirror', 'vec3 filmGlint', 'diffuseColor.a = max( diffuseColor.a, min( 1.0', 'outgoingLight = ( filmBody + filmGlint )', '#include <opaque_fragment>'].map((part: string): number => water.indexOf(part));
  assert.ok(order.every((at: number): boolean => at >= 0));
  assert.deepEqual(order.toSorted((a: number, b: number): number => a - b), order);
});

void test('a third of the floor or more shows through the deepest water, so a puddle never reads as a hole', () => {
  assert.ok(1 - GROUND_FILM.deep > 1 / 3);
  assert.ok(GROUND_FILM.body > 0.4);
});

void test('the shore of a puddle stays inside its mesh, damp band included, and takes no soot-like fringe', () => {
  assert.ok(GROUND_FILM.shoreLow > GROUND_FILM.damp);
  assert.ok(GROUND_FILM.shoreScale < 3);
  assert.ok(GROUND_FILM.shoreSoft < GROUND_FILM.lip);
  assert.doesNotMatch(patchedShader(0.94).fragmentShader, /patchBreak|patchSky/);
});

void test('a glint brighter than the film is thick makes the water solid there, so no screen cuts the glint down', () => {
  const solid: number = FILM_SHINE.indexOf('diffuseColor.a = max( diffuseColor.a, min( 1.0, max( filmGlint.r, max( filmGlint.g, filmGlint.b ) ) ) );');
  assert.ok(FILM_SHINE.indexOf('vec3 filmBody = ( outgoingLight - totalSpecular ) * diffuseColor.a;') < solid);
  assert.ok(solid < FILM_SHINE.indexOf('outgoingLight = ( filmBody + filmGlint ) / max( diffuseColor.a,'));
  assert.ok(solid > 0);
});

void test('a puddle is round: its shore is measured from a smooth place in the mesh, not from the corners of the outline', () => {
  const square: readonly FlatPoint[] = [{ x: 4, z: 4 }, { x: 8, z: 4 }, { x: 8, z: 8 }, { x: 4, z: 8 }, { x: 6, z: 6 }];
  const { places }: PatchForm = patchForm(square, [0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4]);
  assert.deepEqual(places.slice(8), [0, 0]);
  const corner: number = Math.hypot(places[0] ?? 0, places[1] ?? 0);
  assert.ok(corner > 1.1 && corner < Math.SQRT2, String(corner));
  assert.ok(patchedShader(0.94).vertexShader.includes('vPatchPlace = patchPlace;'));
  assert.doesNotMatch(patchedShader(0).vertexShader, /patchPlace/);
});

void test('the mirror fades in with the depth, so the shore shows the floor', () => {
  assert.ok(GROUND_FILM.mirrorDepth > GROUND_FILM.shoreSoft);
  assert.ok(FILM_SHINE.includes(`smoothstep( 0.0, ${String(GROUND_FILM.mirrorDepth)}, filmShape )`));
});

void test('what water mirrors stays far below white and keeps its colour, so a puddle never reads as a pale stain', () => {
  assert.ok(GROUND_FILM.mirrorMost < 0.06);
  assert.ok(GROUND_FILM.mirrorLeast + GROUND_FILM.mirror < 0.05);
  assert.ok(FILM_SHINE.includes(`filmMirror *= min( 1.0, mix( ${String(GROUND_FILM.mirrorMost)}, ${String(GROUND_FILM.litMost)}, filmLit * filmSheen ) / max( max( filmMirror.r`));
});

void test('beside a fire the water gives up its grey sky and takes the colour of the flame in streaks, still far below white', () => {
  assert.ok(GROUND_FILM.litSky < 0.25);
  assert.ok(GROUND_FILM.litMost > GROUND_FILM.mirrorMost * 2 && GROUND_FILM.litMost < 0.2);
  assert.ok(GROUND_FILM.litFrom < GROUND_FILM.litTo);
  assert.ok(FILM_SHINE.includes(`* mix( 1.0, ${String(GROUND_FILM.litSky)}, filmLit )`));
  assert.ok(FILM_SHINE.indexOf('float filmLit =') < FILM_SHINE.indexOf('vec3 filmMirror'));
});

void test('water carries the sky where no lamp reaches it, greyed and kept below the light of the floor, so a puddle at night is no hole', () => {
  const start: number = FILM_SHINE.indexOf('#if NUM_HEMI_LIGHTS > 0');
  const end: number = FILM_SHINE.indexOf('#endif');
  assert.ok(start > FILM_SHINE.indexOf('vec3 filmMirror') && end < FILM_SHINE.indexOf('vec3 filmGlint'));
  assert.match(FILM_SHINE.slice(start, end), /filmMirror = max\( filmMirror, filmSky \* min\( 1\.0,/);
  assert.ok(GROUND_FILM.skyLeast > 0);
  assert.ok(GROUND_FILM.skyMost < 0.06);
  assert.ok(GROUND_FILM.skyGrey > 0.3);
});

void test('the lip of a puddle leans so little that no lamp draws a bright line round the whole shore', () => {
  assert.ok(GROUND_FILM.lipTilt < 0.2);
  assert.ok(GROUND_FILM.lip > GROUND_FILM.shoreSoft * 2);
});

void test('the ring of a drop is gone before the edge of its cell, so no ring is cut off, and every drop falls where its ring is whole', () => {
  assert.ok(FILM_HEAD.includes('min( inside.x, inside.y )'));
  assert.ok(GROUND_FILM.dripFade > 0);
  assert.ok(GROUND_FILM.dripFade < GROUND_FILM.dripInset);
});

void test('the water code never takes a power of a value that can fall below zero', () => {
  assert.deepEqual(unsafeGlsl([FILM_EDGE, FILM_TILT, FILM_SHINE].join('\n')), []);
});

void test('water moves with the clock of the floor and a dry patch has no such code', () => {
  const water: PatchShader = patchedShader(0.94);
  assert.equal(water.uniforms['uPatchTime'], GLOW_CLOCK);
  assert.match(water.fragmentShader, /filmSlope\( vPropWorld\.xz \)/);
  assert.doesNotMatch(patchedShader(0).fragmentShader, /filmSlope|filmMirror/);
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
