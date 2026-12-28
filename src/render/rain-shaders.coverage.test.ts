import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIST_FRAGMENT, STREAK_VERTEX } from './rain-shaders.ts';

void test('mist rejects only fragments already below the final opacity cutoff before reading noise', (): void => {
  const main: string = MIST_FRAGMENT.slice(MIST_FRAGMENT.indexOf('void main()'));
  const cloud: number = main.indexOf('mistNoise(flow)');
  assert.match(main.slice(0, cloud), /float coverage = uStrength \* vFade \* round_;\s+if \(coverage < 0\.002\) discard;/);
  assert.match(main.slice(cloud), /float alpha = coverage \* smoothstep\(0\.3, 0\.8, cloud\);\s+if \(alpha < 0\.002\) discard;/);
});

void test('only rain within torch reach needs a glint calculation', (): void => {
  assert.match(STREAK_VERTEX, /float reach = length\(toward\) \/ uTorchReach;\s+if \(reach >= 1\.0\) continue;\s+float fall = 1\.0 - reach;\s+float glint/);
});
