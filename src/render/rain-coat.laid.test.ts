import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderChunk, ShaderLib } from 'three';
import { patchRainShader, type RainBed } from './rain-coat.ts';
import { STILL_ANCHOR, stillShine } from './still-water.ts';
import { GLOW_CLOCK } from './surface-glow.ts';
import { STILL_LAID } from './water-surface.ts';

const FLOORS: readonly RainBed[] = ['tile', 'lake', 'layers'];
const LAMPS: string = '#include <lights_fragment_begin>';

function laidOver(kind: RainBed, fragmentShader: string = ShaderLib.standard.fragmentShader): string {
  const shader: Parameters<typeof patchRainShader>[0] = { fragmentShader, uniforms: {} };
  patchRainShader(shader, kind, 0.8, GLOW_CLOCK);
  return shader.fragmentShader;
}

function beforeLamps(source: string, lamps: string = LAMPS): string {
  const at: number = source.indexOf(lamps);
  assert.ok(at > 0);
  return source.slice(source.indexOf('float rainClear = 1.0;'), at);
}

void test('a floor gives back less of every light where its reflection covers it, and that is settled before the first lamp', (): void => {
  for (const kind of FLOORS) {
    const source: string = laidOver(kind);
    const laid: string = beforeLamps(source);
    assert.match(laid, /rainClear -= rainHide;\s+material\.diffuseColor \*= rainClear;\s+material\.diffuseContribution \*= rainClear;\s+reflectedLight\.directDiffuse \*= rainClear;/);
    assert.match(laid, /reflectedLight\.directSpecular \+= rainLight \* rainShare;/);
    assert.doesNotMatch(source.slice(source.indexOf(LAMPS)), /rainLight|rainHide|rainImage/);
  }
});

void test('the slope of a wet floor is read on its own, so its whole direction is not held through the lamps', (): void => {
  for (const kind of FLOORS) {
    const source: string = laidOver(kind);
    assert.match(source.slice(0, source.indexOf(LAMPS)), /float rainUp = dot\( nonPerturbedNormal\.zyx, mat3\( viewMatrix \)\[ 1 \]\.zyx \);/);
    assert.doesNotMatch(source, /inverseTransformDirection\( nonPerturbedNormal/);
  }
});

void test('a floor that writes its lamps out takes the reflection at the same place', (): void => {
  const written: string = laidOver('layers', ShaderLib.standard.fragmentShader.replace(LAMPS, ShaderChunk.lights_fragment_begin));
  assert.equal(beforeLamps(written, 'vec3 geometryPosition = - vViewPosition;'), beforeLamps(laidOver('layers')));
  assert.throws((): string => laidOver('layers', ShaderLib.standard.fragmentShader.replace(LAMPS, '')), /no lamps/);
});

void test('the shine of still water gives way to the reflection like the floor under it', (): void => {
  const lake: string = laidOver('lake', ShaderLib.standard.fragmentShader.replace(STILL_ANCHOR, stillShine()));
  assert.ok(stillShine().includes(STILL_LAID));
  assert.ok(!lake.includes(STILL_LAID));
  assert.ok(lake.includes('outgoingLight += stillMirror * stillCover * rainClear;'));
});

void test('a film covers the light of the ground under it after the lamps', (): void => {
  const film: string = laidOver('film');
  assert.doesNotMatch(film, /rainClear/);
  assert.match(film.slice(film.indexOf('vec3 outgoingLight =')), /outgoingLight \+= rainLight \* rainShare - rainBase \* rainHide;/);
});
