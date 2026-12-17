import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SpokenClip, VoiceLines } from './voice-lines.ts';
import { createVoiceLines, VOICE_LINES } from './voice-lines.ts';

interface Clip extends SpokenClip {
  readonly path: string;
  readonly fades: number[];
}

interface Rig {
  readonly lines: VoiceLines;
  readonly playing: Clip[];
  hold(path: string): Opener;
}

interface Opener {
  open(): void;
}

interface Gate<T> {
  readonly promise: Promise<T>;
  readonly waiting: ((value: T) => void)[];
}

function gate<T>(): Gate<T> {
  const waiting: ((value: T) => void)[] = [];
  const promise: Promise<T> = new Promise<T>((resolve: (value: T) => void): void => {
    waiting.push(resolve);
  });
  return { promise, waiting };
}

function clipOf(path: string): Clip {
  const fades: number[] = [];
  const ended: Gate<void> = gate<void>();
  return {
    path,
    fades,
    spoken: ended.promise,
    ended: ended.promise,
    fadeOut(seconds: number): void {
      fades.push(seconds);
      for (const resolve of ended.waiting) resolve();
    },
  };
}

function rig(): Rig {
  const playing: Clip[] = [];
  const held: Map<string, Promise<string>> = new Map<string, Promise<string>>();
  const lines: VoiceLines = createVoiceLines<string>({
    find: (clipId: string): Promise<string | null> => Promise.resolve(`voice/${clipId}.mp3`),
    load: (path: string): Promise<string | null> => held.get(path) ?? Promise.resolve(path),
    play: (path: string): SpokenClip => {
      const clip: Clip = clipOf(path);
      playing.push(clip);
      return clip;
    },
    wait: (): Promise<void> => new Promise<void>((): void => undefined),
  });
  return {
    lines,
    playing,
    hold(path: string): Opener {
      const loading: Gate<string> = gate<string>();
      held.set(path, loading.promise);
      return {
        open(): void {
          for (const resolve of loading.waiting) resolve(path);
        },
      };
    },
  };
}

function settle(turns: number = 10): Promise<void> {
  return turns === 0 ? Promise.resolve() : Promise.resolve().then((): Promise<void> => settle(turns - 1));
}

function paths(clips: readonly Clip[]): readonly string[] {
  return clips.map((clip: Clip): string => clip.path);
}

void test('a talk line from another speaker fades the talk line still playing, so one voice never talks over itself', async (): Promise<void> => {
  const { lines, playing } = rig();
  void lines.talk('warden_guide', 'warden_guide_fell');
  await settle();
  void lines.talk('warden_returned', 'warden_returned_found');
  await settle();
  assert.deepEqual(paths(playing), ['voice/warden_guide_fell.mp3', 'voice/warden_returned_found.mp3']);
  assert.deepEqual(playing[0]?.fades, [VOICE_LINES.fadeSeconds]);
  assert.deepEqual(playing[1]?.fades, []);
  assert.deepEqual(lines.speaking(), ['warden_returned']);
});

void test('a talk line still loading when another talk starts never plays after it', async (): Promise<void> => {
  const voices: Rig = rig();
  const { lines, playing } = voices;
  const loading: Opener = voices.hold('voice/warden_guide_fell.mp3');
  void lines.talk('warden_guide', 'warden_guide_fell');
  await settle();
  void lines.talk('reeve', 'reeve_talk');
  await settle();
  loading.open();
  await settle();
  assert.deepEqual(paths(playing), ['voice/reeve_talk.mp3']);
  assert.deepEqual(lines.speaking(), ['reeve']);
});

void test('closing a talk fades its line and leaves a bark from someone else speaking', async (): Promise<void> => {
  const { lines, playing } = rig();
  void lines.say('warden_lookout', 'warden_lookout_ahead');
  void lines.talk('warden_guide', 'warden_guide_fell');
  await settle();
  lines.hushTalk();
  assert.deepEqual(playing.find((clip: Clip): boolean => clip.path === 'voice/warden_guide_fell.mp3')?.fades, [VOICE_LINES.fadeSeconds]);
  assert.deepEqual(playing.find((clip: Clip): boolean => clip.path === 'voice/warden_lookout_ahead.mp3')?.fades, []);
  assert.deepEqual(lines.speaking(), ['warden_lookout']);
});

void test('a talk line does not cut a bark from another speaker, and a bark does not cut a talk line from another speaker', async (): Promise<void> => {
  const { lines, playing } = rig();
  void lines.say('warden_lookout', 'warden_lookout_ahead');
  await settle();
  void lines.talk('warden_guide', 'warden_guide_fell');
  await settle();
  void lines.say('warden_trader', 'warden_trader_goods');
  await settle();
  assert.deepEqual(
    playing.map((clip: Clip): number => clip.fades.length),
    [0, 0, 0],
  );
  assert.deepEqual(lines.speaking().toSorted(), ['warden_guide', 'warden_lookout', 'warden_trader']);
});
