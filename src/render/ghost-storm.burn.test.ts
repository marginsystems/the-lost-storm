import assert from 'node:assert/strict';
import { test } from 'node:test';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { GHOST_STORM, STORM_BURN } from './ghost-storm.ts';

void test('the last scraps of a burning echo dim and thin out, instead of lying there as white patches', (): void => {
  const { edge, lastEdge, lastBright, closing }: Readonly<Record<'edge' | 'lastEdge' | 'lastBright' | 'closing', number>> = GHOST_STORM.burn;
  assert.ok(lastEdge < edge);
  assert.ok(lastBright < 1);
  assert.ok(closing < 1);
  assert.match(STORM_BURN, /diffuseColor\.a \*= .*smoothstep\( 0\.620, 1\.0, uGhostDissolve \)/);
  assert.deepEqual(unsafeGlsl(STORM_BURN), []);
});
