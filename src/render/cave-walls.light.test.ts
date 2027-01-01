import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IUniform } from 'three';
import { ShaderLib } from 'three';
import type { CaveWallLook } from '../../sim/content/cave-walls.ts';
import { CAVE_WALLS, patchWallShader } from './cave-walls.ts';
import { FACE_LIGHT } from './face-light.ts';
import { placeBounce } from './lit-place.ts';
import { patchPropShader } from './prop-surface.ts';
import { patchBounceShader } from '../three-kit/bounce-light/three-adapter.ts';
import { ZONE_BOUNCE_UNIFORMS } from './zone-bounce.ts';
import { patchZoneLightShader, ZONE_LIGHT_PLACE } from './zone-light-bake.ts';

interface WallShader {
  vertexShader: string;
  fragmentShader: string;
  uniforms: Record<string, IUniform>;
}

const LOOK: CaveWallLook = { id: 'cave', surface: 'cave_wall', tall: 5, low: 1, ragged: 1, shade: '#ffffff', gain: 1 };

function dressed(): WallShader {
  const shader: WallShader = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
  patchPropShader(shader, { tileMetres: 3, wet: 0.5, ground: 0 });
  patchZoneLightShader(shader);
  return shader;
}

void test('the light from above follows the rounded rock, so no flat face of a wall is lit or dark on its own', (): void => {
  const shader: WallShader = dressed();
  assert.ok(shader.fragmentShader.includes(FACE_LIGHT.face));
  patchWallShader(shader, LOOK);
  assert.ok(!shader.fragmentShader.includes(FACE_LIGHT.face));
  const rounded: number = shader.fragmentShader.indexOf('vec3 faceLightNormal = nonPerturbedNormal;');
  assert.ok(rounded > 0 && rounded < shader.fragmentShader.indexOf('dot( faceLightNormal, directLight.direction )'));
});

void test('a wall reads the baked light at its foot, while its bounce light comes from where the rock is', (): void => {
  const shader: WallShader = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
  patchPropShader(shader, { tileMetres: 3, wet: 0.5, ground: 0 });
  patchBounceShader(shader, ZONE_BOUNCE_UNIFORMS);
  placeBounce(shader);
  patchZoneLightShader(shader);
  patchWallShader(shader, LOOK);
  const steps: readonly number[] = ['vec3 vBounceWorld = cameraPosition', 'vBounceWorld + bounceGeoN', ZONE_LIGHT_PLACE, 'zoneLightWorld.xz = vWallFoot;', '( zoneLightWorld.xz - uZoneLightArea.xy )'].map((step: string): number => shader.fragmentShader.indexOf(step));
  assert.ok(steps.every((at: number, index: number): boolean => at > (steps[index - 1] ?? 0)), steps.join(', '));
  assert.match(shader.vertexShader, /varying vec2 vWallFoot;[\s\S]+vWallFoot = uv;/);
});

void test('a wall keeps a little of its chiselled faces, less than half', (): void => {
  const facet: number = CAVE_WALLS.facet;
  assert.ok(facet > 0.1 && facet < 0.5);
});

void test('a wall shader with no flat faces to round off is refused', (): void => {
  const shader: WallShader = dressed();
  shader.fragmentShader = shader.fragmentShader.replace(FACE_LIGHT.face, '');
  assert.throws((): void => patchWallShader(shader, LOOK), /no flat faces/);
});
