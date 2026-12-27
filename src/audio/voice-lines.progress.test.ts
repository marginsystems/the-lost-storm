import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createVoiceLines, type SpokenClip } from './voice-lines.ts';

void test('an interrupted or stale clip cannot donate progress or volume to the next line for the same character', async (): Promise<void> => {
  const cues = new Map<string, () => void>();
  const started = (id: string): Promise<void> => new Promise<void>((resolve: () => void): void => {
    cues.set(id, resolve);
  });
  const lines = createVoiceLines<string>({
    find: (id: string): Promise<string> => Promise.resolve(id),
    load: (path: string): Promise<string> => Promise.resolve(path),
    play(path: string): SpokenClip {
      let stop: (() => void) | null = null;
      const promise = new Promise<void>((resolve: () => void): void => {
        stop = resolve;
      });
      cues.get(path)?.();
      return { spoken: promise, ended: promise, level: (): number => 0.65, progress: (): number => path === 'one' ? 0.8 : 0.07, fadeOut: (): void => stop?.() };
    },
    wait: (): Promise<void> => new Promise<void>((): void => undefined),
  });
  const first = lines.talk('merchant', 'one');
  await started('one');
  assert.deepEqual(lines.speechSample('merchant', 'talk', 'one'), { progress: 0.8, level: 0.65 });
  assert.equal(lines.speechSample('merchant', 'bark', 'one'), null);
  const second = lines.talk('merchant', 'two');
  assert.equal(lines.speechSample('merchant', 'talk', 'one'), null);
  await started('two');
  await first;
  assert.equal(lines.speechSample('merchant', 'talk', 'one'), null);
  assert.deepEqual(lines.speechSample('merchant', 'talk', 'two'), { progress: 0.07, level: 0.65 });
  lines.hushTalk();
  await second;
  assert.equal(lines.speechSample('merchant', 'talk', 'two'), null);
});
