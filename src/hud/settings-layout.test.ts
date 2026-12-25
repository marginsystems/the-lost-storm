import assert from 'node:assert/strict';
import { test } from 'node:test';
import { settingsLayout } from './settings-layout.ts';

void test('content and header changes share one frame and only header changes recenter the tab', (): void => {
  const frames: (() => void)[] = [];
  const calls: string[] = [];
  const resize = settingsLayout((paint: () => void): void => { frames.push(paint); }, (): boolean => true, (): void => { calls.push('fit'); }, (): void => { calls.push('align'); });
  resize(false);
  resize(true);
  resize(false);
  assert.equal(frames.length, 1);
  assert.deepEqual(calls, []);
  frames.shift()?.();
  assert.deepEqual(calls, ['align', 'fit']);
  resize(false);
  frames.shift()?.();
  assert.deepEqual(calls, ['align', 'fit', 'fit']);
});

void test('closed settings skip queued writes and later changes still work', (): void => {
  const frames: (() => void)[] = [];
  let open: boolean = true;
  let fits: number = 0;
  const resize = settingsLayout((paint: () => void): void => { frames.push(paint); }, (): boolean => open, (): void => { fits += 1; }, (): void => assert.fail('stale alignment'));
  resize(true);
  open = false;
  frames.shift()?.();
  resize(true);
  assert.equal(frames.length, 0);
  assert.equal(fits, 0);
  open = true;
  resize(false);
  frames.shift()?.();
  assert.equal(fits, 1);
});
