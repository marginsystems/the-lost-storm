import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LevelMoment } from './level-light.ts';
import { lightHero } from './level-light.ts';

interface Seen {
  readonly moment: LevelMoment;
  readonly calls: string[];
}

function seen(still: boolean): Seen {
  const calls: string[] = [];
  const moment: LevelMoment = {
    camera: { levelUp: (): void => { calls.push('camera'); } },
    light: { rise: (hero: number): void => { calls.push(`light ${hero}`); } },
    flashes: { flash: (x: number, _y: number, z: number): void => { calls.push(`flash ${x} ${z}`); } },
    still,
  };
  return { moment, calls };
}

void test('a level and a last stand light the hero where they stand, and reduced motion leaves only the rising light out', (): void => {
  const moving: Seen = seen(false);
  lightHero(moving.moment, 7, { x: 3, z: -2 });
  assert.deepEqual(moving.calls, ['camera', 'light 7', 'flash 3 -2']);
  const still: Seen = seen(true);
  lightHero(still.moment, 7, { x: 3, z: -2 });
  assert.deepEqual(still.calls, ['camera', 'flash 3 -2']);
});
