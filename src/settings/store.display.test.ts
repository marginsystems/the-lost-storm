import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { KeyValueStore } from '../backend/backend.ts';
import { AUTO_DISPLAY } from './display.ts';
import { createSettingsStore } from './store.ts';

void test('MSAA waits for restart while live settings persist and reset without changing diagnostics', (): void => {
  let data: string | null = null;
  const storage: KeyValueStore = {
    read: (): string | null => data,
    write: (_key: string, value: string): boolean => {
      data = value;
      return true;
    },
    remove: (): void => { data = null; },
  };
  const build = { flasks: 2, ladder: true };
  const first = createSettingsStore(storage, [], build);
  first.setQuality('low');
  first.setDisplay({ shadows: '2048', bloom: 'on' });
  assert.equal(first.preset().bloom, true);
  assert.equal(first.preset().shadows, true);
  assert.equal(first.preset().shadowSize, 2048);
  first.setShowFps(true);
  first.setDisplay({ shadows: 'off', resolution: 'native', bloom: 'off', filter: 'taa' });
  assert.equal(first.preset().bloom, false);
  assert.equal(first.preset().shadows, false);
  assert.equal(first.restartRequired(), false);
  first.setDisplay({ samples: '2' });
  assert.equal(first.restartRequired(), true);
  const next = createSettingsStore(storage, [], build);
  assert.equal(next.restartRequired(), false);
  assert.deepEqual(next.get().graphics, first.get().graphics);
  next.resetGraphics();
  assert.equal(next.restartRequired(), true);
  assert.deepEqual(next.get().graphics.display, AUTO_DISPLAY);
  assert.equal(next.get().graphics.showFps, true);
  next.setDisplay({ samples: '2' });
  assert.equal(next.restartRequired(), false);
});

void test('a look being prepared is told once when it starts and once when it ends, and is not stored', (): void => {
  const written: string[] = [];
  const store = createSettingsStore({ read: (): null => null, write: (_key: string, value: string): boolean => written.push(value) > 0, remove: (): void => undefined }, [], { flasks: 2, ladder: true });
  const told: boolean[] = [];
  store.subscribe((): void => void told.push(store.preparing()));
  store.setPreparing(true);
  store.setPreparing(true);
  store.setPreparing(false);
  assert.deepEqual(told, [true, false]);
  assert.deepEqual(written, []);
});
