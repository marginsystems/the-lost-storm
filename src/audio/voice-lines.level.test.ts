import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createVoiceLines, type SpokenClip, type VoiceLines } from './voice-lines.ts';

void test('only the current speaker and active talk can drive a portrait, including pauses', async (): Promise<void> => {
  const levels: Map<string, number> = new Map<string, number>([['first', 0.6], ['second', 0.8]]);
  const endings: Map<string, () => void> = new Map<string, () => void>();
  const ready: Map<string, () => void> = new Map<string, () => void>();
  const started = (id: string): Promise<void> => new Promise<void>((resolve: () => void): void => {
    ready.set(id, resolve);
  });
  const lines: VoiceLines = createVoiceLines<string>({
    find: (id: string): Promise<string> => Promise.resolve(id),
    load: (path: string): Promise<string> => Promise.resolve(path),
    play: (path: string): SpokenClip => {
      const spoken: Promise<void> = new Promise<void>((resolve: () => void): void => {
        endings.set(path, resolve);
      });
      ready.get(path)?.();
      return { spoken, ended: spoken, fadeOut: (): void => endings.get(path)?.(), level: (): number => levels.get(path) ?? 0 };
    },
    wait: (): Promise<void> => new Promise<void>((): void => undefined),
  });
  const first = lines.talk('guide', 'first');
  assert.equal(lines.speechLevel('guide', 'talk'), null);
  await started('first');
  assert.equal(lines.speechLevel('guide', 'talk'), 0.6);
  levels.set('first', 0);
  assert.equal(lines.speechLevel('guide', 'talk'), 0);
  const bark = lines.say('watcher', 'aside');
  await started('aside');
  assert.equal(lines.speechLevel('watcher', 'talk'), null);
  assert.equal(lines.speechLevel('watcher', 'bark'), 0);
  const second = lines.talk('visitor', 'second');
  await started('second');
  await first;
  assert.equal(lines.speechLevel('guide', 'talk'), null);
  assert.equal(lines.speechLevel('visitor', 'talk'), 0.8);
  endings.get('second')?.();
  await second;
  assert.equal(lines.speechLevel('visitor', 'talk'), null);
  lines.hush();
  await bark;
});
