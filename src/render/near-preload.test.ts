import assert from 'node:assert/strict';
import { test } from 'node:test';
import { preloadNearby } from './near-preload.ts';
import { OPEN_GATE } from './paced-work.ts';

void test('nearby maps load at most two models and one surface together and recover from misses', async (): Promise<void> => {
  const requested: string[] = [];
  let models: number = 0;
  let surfaces: number = 0;
  let peakModels: number = 0;
  let peakSurfaces: number = 0;
  await preloadNearby({ models: new Set(['a', 'b', 'c', 'd']), surfaces: new Set(['stone', 'wood']) }, {
    gate: OPEN_GATE,
    live: (): boolean => true,
    model: async (path: string): Promise<void> => {
      requested.push(path);
      models += 1;
      peakModels = Math.max(peakModels, models);
      await Promise.resolve();
      models -= 1;
      if (path === 'a') throw new Error('missing');
    },
    surface: async (id: string): Promise<void> => {
      requested.push(id);
      surfaces += 1;
      peakSurfaces = Math.max(peakSurfaces, surfaces);
      await Promise.resolve();
      surfaces -= 1;
    },
  });
  assert.equal(peakModels, 2);
  assert.equal(peakSurfaces, 1);
  assert.deepEqual(requested.toSorted(), ['a', 'b', 'c', 'd', 'stone', 'wood']);
});

void test('changing the view while waiting for frame budget cancels queued neighbours', async (): Promise<void> => {
  let live: boolean = true;
  const requested: string[] = [];
  const load = (id: string): Promise<void> => {
    requested.push(id);
    return Promise.resolve();
  };
  await preloadNearby({ models: new Set(['a', 'b', 'c']), surfaces: new Set(['stone']) }, {
    gate: { ...OPEN_GATE, turn: (): Promise<void> => {
      live = false;
      return Promise.resolve();
    } },
    live: (): boolean => live,
    model: load,
    surface: load,
  });
  assert.deepEqual(requested, []);
});
