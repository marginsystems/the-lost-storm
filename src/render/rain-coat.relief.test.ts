import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderLib } from 'three';
import { patchRainShader, RAIN_COAT, type RainBed } from './rain-coat.ts';
import { clearRainSteps, pressRain, rainWaves, WAKE } from './rain-steps.ts';
import { GLOW_CLOCK } from './surface-glow.ts';

function receiver(kind: RainBed): string {
  const shader = { fragmentShader: ShaderLib.standard.fragmentShader, uniforms: {} };
  patchRainShader(shader, kind, 0.76, GLOW_CLOCK);
  return shader.fragmentShader;
}

void test('shallow pools retain the underlying stone while deep sheets and transparent film keep an unbroken reflection', (): void => {
  assert.ok(RAIN_COAT.worn + RAIN_COAT.joint + RAIN_COAT.relief <= 1);
  for (const kind of ['tile', 'layers', 'lake'] as const) {
    const source: string = receiver(kind);
    assert.match(source, /rainShallow = \( 1\.0 - rainSolid \)/);
    assert.match(source, kind === 'tile' ? /rainStone = rainShallow .*groundCrack/ : /rainStone = rainShallow .*floorWater\.y/);
    const wear: number = source.indexOf('float rainWear =');
    assert.ok(wear > 0 && wear < source.indexOf('normal = normalize( mix( normal, mat3( viewMatrix )'));
    assert.match(source, /rainShare \*= 1\.0 - rainStone .*rainBright/);
  }
  assert.match(receiver('film'), /float rainStone = 0\.0;/);
});

void test('only the toe wave carries the stride forward and its back edge still travels away from the foot', (): void => {
  const source: string = receiver('tile');
  assert.match(source, /radial = p - wake\.xy/);
  clearRainSteps();
  pressRain(0, 0, 1, 0, 0, WAKE.step);
  const [heel, toe] = rainWaves(1 + WAKE.delay);
  assert.equal(heel?.x, -WAKE.apart);
  assert.ok(toe !== undefined && Math.abs(toe.x - (WAKE.apart + WAKE.apart * 2 * WAKE.carry)) < 1e-6);
  clearRainSteps();
  assert.ok(WAKE.apart * 2 * WAKE.carry < WAKE.speed - WAKE.shift);
});
