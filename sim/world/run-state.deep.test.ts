import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../content/content.ts';
import { depthPressure, LADDER } from './run-state.ts';

const depths = loadContent().runTable.depths;
const TEN: number = 10;
const STEP: number = 1.45;

function life(depth: number): number {
  return 1 + depthPressure(depths, depth).life;
}

function damage(depth: number): number {
  return 1 + depthPressure(depths, depth).damage;
}

void test('nothing up to the deep changes, and the curve has no jump where it turns', (): void => {
  assert.ok(Math.abs(life(LADDER.deep) - 2.26 * LADDER.lifeGrowth ** (LADDER.deep - LADDER.initial)) < 1e-9);
  assert.ok(Math.abs(damage(LADDER.deep) - 1.9 * LADDER.damageGrowth ** (LADDER.deep - LADDER.initial)) < 1e-9);
  assert.ok(Math.abs(life(LADDER.deep + 1) / life(LADDER.deep) - LADDER.deepLife) < 1e-9);
  assert.ok(Math.abs(damage(LADDER.deep + 1) / damage(LADDER.deep) - LADDER.deepDamage) < 1e-9);
});

void test('past the deep a monster lives less longer and hits more harder, and every ten depths stay far harder than the last', (): void => {
  for (let depth: number = LADDER.deep; depth < depths.max; depth += TEN) {
    const longer: number = life(depth + TEN) / life(depth);
    const harder: number = damage(depth + TEN) / damage(depth);
    assert.ok(longer < LADDER.lifeGrowth ** TEN);
    assert.ok(harder > LADDER.damageGrowth ** TEN);
    assert.ok(longer * harder >= STEP, `${depth}`);
  }
});
