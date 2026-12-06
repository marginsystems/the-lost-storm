import assert from 'node:assert/strict';
import { test } from 'node:test';
import { creatorFrame, nextHairStyle } from './character-creator-model.ts';
import type { HeroChoice, HeroOption } from './hero-choice.ts';

const OPTIONS: readonly HeroOption[] = [
  { id: 'man', name: 'Man', finds: null },
  { id: 'woman', name: 'Woman', finds: null },
  { id: 'wight_man', name: 'Wight man', finds: null },
  { id: 'wight_woman', name: 'Wight woman', finds: null },
];

function choosing(chosen: string | null, options: readonly HeroOption[] = OPTIONS): HeroChoice {
  return { kind: 'choose', options, chosen };
}

void test('a fresh two-body creator starts on the chosen human frame or defaults to man', (): void => {
  assert.equal(creatorFrame(choosing(null), false), 'man');
  assert.equal(creatorFrame(choosing('man'), false), 'man');
  assert.equal(creatorFrame(choosing('woman'), false), 'woman');
});

void test('existing characters and legacy frames retain the ordinary lobby', (): void => {
  assert.equal(creatorFrame(choosing('woman'), true), null);
  assert.equal(creatorFrame(choosing('wight_man'), false), null);
  assert.equal(creatorFrame(choosing('wight_woman'), false), null);
  assert.equal(creatorFrame({ kind: 'fixed', id: 'woman', name: 'Woman' }, false), null);
  assert.equal(creatorFrame(null, false), null);
  assert.equal(creatorFrame(choosing('man', OPTIONS.slice(0, 1)), false), null);
});

void test('either direction wraps through all five hairstyles without leaving the supported range', (): void => {
  assert.deepEqual([0, 1, 2, 3, 4].map((value: number): number => nextHairStyle(value, 1)), [1, 2, 3, 4, 0]);
  assert.deepEqual([0, 1, 2, 3, 4].map((value: number): number => nextHairStyle(value, -1)), [4, 0, 1, 2, 3]);
});
