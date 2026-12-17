import assert from 'node:assert/strict';
import { test } from 'node:test';
import { worldIn } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { zoneBannerLine } from './zone-banner-line.ts';

const CONTENT: Content = loadContent();

void test('a town says it is safe ground when the hero walks in', (): void => {
  assert.equal(zoneBannerLine(worldIn(CONTENT, 'the_landing', 2)), 'Safe ground. Your flasks are full.');
  assert.equal(zoneBannerLine(worldIn(CONTENT, 'hideout', 2)), 'Safe ground. Your flasks are full.');
});

void test('a wild zone has no line under its name', (): void => {
  assert.equal(zoneBannerLine(worldIn(CONTENT, 'the_threshold', 2)), null);
});
