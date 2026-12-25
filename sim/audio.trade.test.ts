import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SoundCue } from './audio.ts';
import { cuesForCoins, uiActionForCommand } from './audio.ts';
import type { AudioDef } from './content/audio.ts';
import { loadAudio } from './content/audio.ts';
import { loadContent } from './content/content.ts';

const audio: AudioDef = loadAudio(loadContent());

void test('asking to buy or sell is silent until the gold changes hands', (): void => {
  assert.equal(uiActionForCommand({ type: 'trade', action: { type: 'buy', index: 0 } }), null);
  assert.equal(uiActionForCommand({ type: 'trade', action: { type: 'sell_many', uids: [1] } }), null);
  assert.equal(uiActionForCommand({ type: 'trade', action: { type: 'identify_all' } }), null);
  assert.equal(uiActionForCommand({ type: 'trade', action: { type: 'hire_porter' } }), null);
  assert.equal(uiActionForCommand({ type: 'trade', action: { type: 'stash', inventoryIndex: 0 } }), 'equip');
  assert.equal(uiActionForCommand({ type: 'trade', action: { type: 'stash_gear' } }), 'equip');
});

function heard(gained: boolean): readonly string[] {
  return cuesForCoins(audio, gained).map((cue: SoundCue): string => cue.sound);
}

void test('coins that come in sound like picked up gold and coins that go out like dropped gold', (): void => {
  assert.deepEqual(heard(true), ['coin_pickup']);
  assert.deepEqual(heard(false), ['coin_drop']);
});
