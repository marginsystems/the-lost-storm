import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CREATOR_BEARD, CREATOR_HAIR, type CreatorStyle } from '../../sim/appearance.ts';
import { creatorFrame, nextStyle } from './character-creator-model.ts';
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

void test('each body cycles through its hairstyles and the beard selector wraps through clean shaven', (): void => {
  const hair: readonly (readonly CreatorStyle[])[] = [CREATOR_HAIR.man, CREATOR_HAIR.woman];
  for (const styles of hair) {
    assert.deepEqual([0, 1, 2, 3, 4, 5].map((value: number): number => nextStyle(value, 1, styles)), [1, 2, 3, 4, 5, 0]);
    assert.deepEqual([0, 1, 2, 3, 4, 5].map((value: number): number => nextStyle(value, -1, styles)), [5, 0, 1, 2, 3, 4]);
  }
  assert.deepEqual([0, 1, 2, 3].map((value: number): number => nextStyle(value, 1, CREATOR_BEARD)), [1, 2, 3, 0]);
  assert.deepEqual([0, 1, 2, 3].map((value: number): number => nextStyle(value, -1, CREATOR_BEARD)), [3, 0, 1, 2]);
});
