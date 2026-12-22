import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readLongFrame } from './long-frames.ts';

void test('a long frame keeps its span, its script time and its longest script', (): void => {
  const entry: unknown = {
    startTime: 100,
    duration: 250,
    blockingDuration: 130,
    scripts: [
      { duration: 40, invoker: 'BUTTON.onclick', sourceFunctionName: 'click' },
      { duration: 120, invoker: 'FrameRequestCallback', sourceFunctionName: 'step' },
      { duration: 'long', invoker: 'FrameRequestCallback' },
    ],
  };
  assert.deepEqual(readLongFrame(entry), { start: 100, end: 350, busyMs: 180, scriptMs: 160, longestMs: 120, longest: 'FrameRequestCallback step' });
});

void test('an entry without scripts still has its span, and junk reads as none', (): void => {
  assert.deepEqual(readLongFrame({ startTime: 5, duration: 60 }), { start: 5, end: 65, busyMs: 0, scriptMs: 0, longestMs: 0, longest: '' });
  assert.equal(readLongFrame({ startTime: 'now', duration: 60 }), null);
  assert.equal(readLongFrame(null), null);
});

void test('a frame that waited for the graphics chip was not busy, however long it took', (): void => {
  assert.equal(readLongFrame({ startTime: 5, duration: 212, blockingDuration: 0, renderStart: 214 })?.busyMs, 0);
});
