import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IUniform } from 'three';
import { ShaderLib } from 'three';
import type { GlowLit, SurfaceGlow } from '../../sim/content/types.ts';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { glowKey, patchGlowShader } from './surface-glow.ts';
import { patchGroundShader } from './wet-ground.ts';

const TINTED: SurfaceGlow = { color: '#ff5a14', strength: 1.5, cover: 0.95, cracks: 0, scale: 3.6, flow: 0.2, pulse: 0.12, lit: 'tint' };

interface Patched {
  vertexShader: string;
  fragmentShader: string;
  uniforms: Record<string, IUniform>;
}

function patched(lit: GlowLit): Patched {
  const shader: Patched = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
  patchGroundShader(shader, 0);
  patchGlowShader(shader, { ...TINTED, lit });
  return shader;
}

void test('lava on a ground of its own is the shared liquid, with no plate lines and no glow by tint', (): void => {
  for (const lit of ['vein', 'pool'] as const) {
    const { fragmentShader, uniforms } = patched(lit);
    assert.deepEqual(unsafeGlsl(fragmentShader), []);
    assert.match(fragmentShader, /lavaPass\( vGroundXZ/);
    assert.doesNotMatch(fragmentShader, /glowPlates|glowRiver/);
    assert.ok(uniforms['uLavaField'] !== undefined && uniforms['uLavaDetail'] !== undefined && uniforms['uLavaSteps'] !== undefined);
  }
  assert.doesNotMatch(patched('tint').fragmentShader, /lavaPass/);
});

void test('a vein is cut into its crust and a pool fills its share of the ground', (): void => {
  assert.match(patched('vein').fragmentShader, /lavaStepY, groundShare, vec2\( -9\.0, 0\.0 \)/);
  assert.match(patched('pool').fragmentShader, /lavaStepY, 0\.0, vec2\( \( groundShare - groundCut \)/);
});

void test('tint, vein and pool compile apart', (): void => {
  const keys: ReadonlySet<string> = new Set((['tint', 'vein', 'pool'] as const).map((lit: GlowLit): string => glowKey({ ...TINTED, lit })));
  assert.equal(keys.size, 3);
});
