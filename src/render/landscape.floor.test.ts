import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderLib, Vector2 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';
import { landscapePalette, patchLandscape, requestLandscape } from './landscape.ts';
import type { ShaderSource } from './prop-surface.ts';
import { patchPropShader } from './prop-surface.ts';
import { patchGroundShader } from './wet-ground.ts';

function physical(): ShaderSource {
  return { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
}

void test('the opening shore keeps its full weathering and its wide light', (): void => {
  const shore = landscapePalette(must(loadContent().zones.get('between'), 'between'));
  assert.equal(shore.cover, 1);
  assert.equal(shore.gather, 0);
});

void test('only a floor thins its weathering, a prop keeps all of its own', (): void => {
  const floor: ShaderSource = physical();
  patchGroundShader(floor, 0.5);
  patchLandscape(floor, false);
  assert.match(floor.fragmentShader, /float landCover = uLandFloor\.x;/);
  const prop: ShaderSource = physical();
  patchPropShader(prop, { tileMetres: null, wet: 0, ground: 0 });
  assert.match(prop.fragmentShader, /float landCover = 1\.;/);
});

void test('the drawn zone sets how thin its coat is and how far its light gathers', (): void => {
  const zone = must(loadContent().zones.get('hideout'), 'hideout');
  const floor: ShaderSource = physical();
  patchGroundShader(floor, 0.5);
  patchLandscape(floor, false);
  const release = requestLandscape(zone, false)();
  const value: unknown = floor.uniforms['uLandFloor']?.value;
  assert.ok(value instanceof Vector2);
  const palette = landscapePalette(zone);
  assert.deepEqual(value.toArray(), [palette.cover, palette.gather]);
  release();
});
