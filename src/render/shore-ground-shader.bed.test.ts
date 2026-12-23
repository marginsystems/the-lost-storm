import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SHORE_GROUND_LOOK, shoreGroundParts } from './shore-ground-shader.ts';

type Pool = Readonly<Record<'rim' | 'rimDark' | 'shallow' | 'dark' | 'depth' | 'edge' | 'damp' | 'sandy', number>>;

const STEP: number = 0.3;

void test('the ground darkens to a wet rim before a pool begins, so the water has no cut edge', (): void => {
  const { surface } = shoreGroundParts();
  const { rim, rimDark, shallow, damp }: Pool = SHORE_GROUND_LOOK.pool;
  assert.ok(rim > 0 && rim < damp);
  assert.ok(Math.abs(rimDark - shallow) < STEP * shallow, `${rimDark} outside, ${shallow} inside`);
  assert.ok(surface.indexOf('poolRim =') > surface.indexOf('float level ='));
  assert.match(surface, /poolRim \* \( 1\.0 - pool \)/);
});

void test('a pool lies on a bed of sand that shows through its shallows and darkens slowly with depth', (): void => {
  const { surface } = shoreGroundParts();
  const { depth, edge, dark, shallow, sandy }: Pool = SHORE_GROUND_LOOK.pool;
  assert.ok(depth > edge * 2);
  assert.ok(dark > 0.3 && dark < shallow);
  assert.ok(sandy > 0 && sandy < 1);
  assert.ok(surface.indexOf('mix( ground, sand, pool') < surface.indexOf('ground *= mix( 1.0'));
});
