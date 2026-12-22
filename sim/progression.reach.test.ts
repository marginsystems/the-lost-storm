import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content/content.ts';
import type { XpCurve } from './content/types.ts';
import { applyXp, xpToNextLevel, xpToReach } from './progression.ts';

const curve: XpCurve = loadContent().player.xp;

void test('the experience still missing for a level lands the hero exactly on it', (): void => {
  const missing: number = xpToReach(curve, 1, 40, 3);
  assert.equal(missing, xpToNextLevel(curve, 1) + xpToNextLevel(curve, 2) - 40);
  assert.deepEqual(applyXp(curve, 1, 40, missing), { level: 3, xp: 0, levelsGained: 2 });
});

void test('a hero already at the level is missing nothing', (): void => {
  assert.equal(xpToReach(curve, 2, 0, 2), 0);
  assert.equal(xpToReach(curve, 9, 12, 2), 0);
  assert.equal(xpToReach(curve, 1, 0, 0), 0);
});

void test('a level past the cap asks only for the cap', (): void => {
  assert.equal(xpToReach(curve, curve.maxLevel - 1, 0, curve.maxLevel + 5), xpToNextLevel(curve, curve.maxLevel - 1));
  assert.equal(xpToReach(curve, curve.maxLevel, 0, curve.maxLevel + 5), 0);
});
