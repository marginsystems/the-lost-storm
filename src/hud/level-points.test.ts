import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorldEvent } from '../../sim/world/types.ts';
import { pointsGained } from './level-points.ts';

const HERO: number = 1;
const FRIEND: number = 2;

void test('the level banner counts every point that came with the level, and only the hero\'s own', (): void => {
  const events: readonly WorldEvent[] = [
    { type: 'chart_point', hero: HERO, source: 'level', points: 2 },
    { type: 'level_up', hero: HERO, level: 2 },
    { type: 'chart_point', hero: FRIEND, source: 'level', points: 2 },
    { type: 'chart_point', hero: HERO, source: 'first_moment', points: 1 },
  ];
  assert.equal(pointsGained(events, HERO), 3);
  assert.equal(pointsGained([{ type: 'level_up', hero: HERO, level: 2 }], HERO), 0);
});
