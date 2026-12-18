import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content/content.ts';
import type { Content, XpGap } from './content/types.ts';
import { xpLevel } from './progression.ts';

const content: Content = loadContent();
const open: XpGap = { band: 5, widenEvery: 10, soft: 2, power: 3, floor: 0.05, above: true, aboveLevels: null };
const reach: XpGap = { ...open, aboveLevels: 3 };

void test('without a reach a foe pays experience at its own level', (): void => {
  assert.equal(xpLevel(open, 60, 67), 67);
  assert.equal(xpLevel(open, 60, 55), 55);
});

void test('a foe above the hero pays experience at most the reach above the hero', (): void => {
  assert.equal(xpLevel(reach, 60, 67), 63);
  assert.equal(xpLevel(reach, 60, 63), 63);
  assert.equal(xpLevel(reach, 60, 61), 61);
});

void test('a foe at or below the hero pays at its own level whatever the reach', (): void => {
  assert.equal(xpLevel(reach, 60, 60), 60);
  assert.equal(xpLevel(reach, 60, 52), 52);
});

void test('the shipped curve limits experience from foes above the hero', (): void => {
  const reachAbove: number | null = content.player.xp.gap.aboveLevels;
  assert.ok(reachAbove !== null && reachAbove > 0 && reachAbove < content.player.xp.gap.band);
});
