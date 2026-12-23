import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ShaderSource } from './prop-surface.ts';
import { glimpseUniforms, patchVeil, VOID_GLIMPSE } from './void-glimpse.ts';

type Tide = Readonly<Record<'open' | 'gap' | 'patch' | 'red' | 'green' | 'blue', number>>;
type Froth = Readonly<Record<'froth' | 'frothFrom' | 'frothTo' | 'share', number>>;

function veilText(): string {
  const shader: ShaderSource = { uniforms: {}, vertexShader: 'void main() {\n#include <project_vertex>\n}', fragmentShader: 'void main() {\n#include <map_fragment>\n#include <opaque_fragment>\n}' };
  patchVeil(shader, glimpseUniforms(0));
  return shader.fragmentShader;
}

void test('the foam on a ruin breaks along the ground in both directions, so it never draws one white line under a wall', (): void => {
  const text: string = veilText();
  assert.match(text, /float tidePatch = propNoise\( vPropWorld\.xz \* /);
  assert.match(text, /float tideFoam = .*smoothstep\( .*, tidePatch \)/);
  const { open, gap, patch }: Tide = VOID_GLIMPSE.tide;
  assert.ok(open > 0.35 && gap > open && gap < 0.75);
  assert.ok(1 / patch < 0.6, `${1 / patch} m`);
});

void test('the foam on a ruin is no whiter than the foam round it', (): void => {
  const { red, green, blue }: Tide = VOID_GLIMPSE.tide;
  assert.ok(Math.max(red, green, blue) < 0.6);
  assert.ok(blue > green && green > red);
});

void test('the foam on a ruin is loose froth that never covers the stone', (): void => {
  const { froth, frothFrom, frothTo, share }: Froth = VOID_GLIMPSE.tide;
  assert.ok(share < 0.6);
  assert.ok(froth > VOID_GLIMPSE.tide.patch * 3);
  assert.ok(frothFrom > 0.3 && frothTo > frothFrom);
  assert.match(veilText(), /float tideFoam = tideFroth \* /);
});
