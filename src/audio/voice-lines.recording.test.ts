import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createVoiceLines, type SpeechSample, type SpokenClip } from './voice-lines.ts';

interface Gate<T> {
  readonly promise: Promise<T>;
  resolve(value: T): void;
}

function gate<T>(): Gate<T> {
  const waiting: ((value: T) => void)[] = [];
  const promise = new Promise<T>((resolve: (value: T) => void): void => {
    waiting.push(resolve);
  });
  return { promise, resolve: (value: T): void => waiting[0]?.(value) };
}

void test('a skipped load cannot move the current portrait or restart an older recording', async (): Promise<void> => {
  const sample: SpeechSample = { level: 0.8, progress: 0.3, recording: { elapsedMs: 170, leadMs: 20, durationMs: 800 } };
  const pending = gate<string>();
  const started = gate<void>();
  const lines = createVoiceLines<string>({
    find: (clip: string): Promise<string | null> => clip === 'first' ? pending.promise : Promise.resolve(clip + '.adabc12345.mp3'),
    load: (path: string): Promise<string> => Promise.resolve(path),
    play(path: string): SpokenClip {
      assert.equal(path, 'second.adabc12345.mp3');
      const done = gate<void>();
      started.resolve();
      return { sample: (): SpeechSample => sample, spoken: done.promise, ended: done.promise, fadeOut: (): void => done.resolve() };
    },
    wait: (): Promise<void> => new Promise<void>((): void => undefined),
  });
  const first = lines.talk('guide', 'first');
  assert.equal(lines.speechSample('guide', 'talk', 'first')?.waiting, true);
  const second = lines.talk('guide', 'second');
  assert.equal(lines.speechSample('guide', 'talk', 'first'), null);
  assert.equal(lines.speechSample('guide', 'talk', 'second')?.waiting, true);
  await started.promise;
  pending.resolve('first');
  await first;
  assert.deepEqual(lines.speechSample('guide', 'talk', 'second'), { ...sample, recording: { ...sample.recording, version: 'adabc12345' } });
  lines.hushTalk();
  await second;
  assert.equal(lines.speechSample('guide', 'talk', 'second'), null);
});
