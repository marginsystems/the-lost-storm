import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ZoneAmbience } from '../../sim/content/audio.ts';
import { createAmbienceBed } from './ambience-bed.ts';

void test('zone changes and retries before audio unlock do not queue loop loads', (): void => {
  let loads: number = 0;
  const bed = createAmbienceBed({
    graph: (): null => null,
    loader: {
      current: (): null => null,
      ready: (): Promise<void> => {
        loads += 1;
        return Promise.resolve();
      },
      ensure: (): void => undefined,
      onLoaded: (): void => undefined,
      onFailed: (): void => undefined,
    },
    load: (): Promise<null> => Promise.resolve(null),
    random: (): number => 0.5,
    trigger: (): void => undefined,
  });
  for (const sound of ['wind', 'rain']) {
    const zone: ZoneAmbience = { loops: [{ sound, volume: 1 }], score: null, stingers: [] };
    bed.start(zone, (): null => null, 1);
    bed.retryLoops();
    bed.step(40);
    bed.stop(1);
  }
  assert.equal(loads, 0);
});
