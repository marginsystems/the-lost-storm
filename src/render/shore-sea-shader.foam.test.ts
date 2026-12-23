import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SHORE_SEA_LOOK, shoreSeaParts } from './shore-sea-shader.ts';

type RockFoam = Readonly<Record<'open' | 'openBy' | 'solid' | 'solidBy', number>>;

function smoothstep(from: number, to: number, value: number): number {
  const t: number = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

function foamAt(spread: number, froth: number): number {
  const { open, openBy, solid, solidBy }: RockFoam = SHORE_SEA_LOOK.rocks;
  return spread * smoothstep(open - openBy * spread, solid - solidBy * spread, froth);
}

void test('the white water round a rock is whole at its foot and torn further out, never an even outline', (): void => {
  const common: number = 0.7;
  assert.ok(foamAt(1, common) > 0.9);
  assert.ok(foamAt(1, 0.3) < 0.05);
  assert.ok(foamAt(0.5, common) < 0.15);
  assert.ok(foamAt(0.5, 0.95) > 0.4);
  assert.equal(foamAt(0.2, common), 0);
});

void test('the froth is known before the first foam that reads it', (): void => {
  const { surface } = shoreSeaParts();
  const known: number = surface.indexOf('float seaFroth =');
  assert.ok(known > 0);
  for (const user of ['float seaLace', 'float seaTorn', 'float seaCollar']) assert.ok(surface.indexOf(user) > known, user);
  assert.equal(surface.split('float seaFroth =').length, 2);
});
