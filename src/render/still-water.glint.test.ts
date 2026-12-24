import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderLib } from 'three';
import type { FloorLayerLook, FloorLayout } from './floor-material.ts';
import { patchFloorShader } from './floor-material.ts';
import { glsl } from './glsl.ts';
import { HERO_GLINT } from './hero-glint.ts';
import { stillHeroGlint } from './still-water.ts';

const DRY: FloorLayerLook = { tint: '#ffffff', shade: 1, roughness: 1, normalScale: 1, scale: 0.25, glow: null };
const LAKE: FloorLayerLook = { ...DRY, still: true };
const DRY_LINE: string = `glintNow *= ${glsl(HERO_GLINT.share)};`;

function floor(layers: readonly FloorLayerLook[]): string {
  const layout: FloorLayout = { layers, fringes: [1], blends: [0], fringeOrder: [0], blendOrder: [0], wet: 0.65, tiled: false };
  const shader: { vertexShader: string; fragmentShader: string } = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
  patchFloorShader(shader, layout);
  return shader.fragmentShader;
}

void test('the unseen light that follows the hero has no mirror image on still water and keeps its faint glint on the bank', (): void => {
  const lake: string = floor([DRY, LAKE]);
  assert.equal(stillHeroGlint(), `${glsl(HERO_GLINT.share)} * ( 1.0 - stillCover )`);
  assert.ok(lake.includes(`glintNow *= ${stillHeroGlint()};`));
  assert.ok(!lake.includes(DRY_LINE));
  assert.ok(lake.indexOf('float stillCover =') < lake.indexOf('glintNow *='));
});

void test('a floor without still water keeps the glint it had', (): void => {
  const dry: string = floor([DRY, DRY]);
  assert.ok(dry.includes(DRY_LINE));
  assert.doesNotMatch(dry, /stillCover/);
});
