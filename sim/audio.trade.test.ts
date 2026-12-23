import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cuesForUi, uiActionForCommand } from './audio.ts';
import type { AudioDef } from './content/audio.ts';
import { loadAudio } from './content/audio.ts';
import { loadContent } from './content/content.ts';

const audio: AudioDef = loadAudio(loadContent());

void test('asking to buy or sell is silent until the gold changes hands', (): void => {
  assert.equal(uiActionForCommand({ type: 'trade', action: { type: 'buy', index: 0 } }), null);
  assert.equal(uiActionForCommand({ type: 'trade', action: { type: 'sell_many', uids: [1] } }), null);
  assert.equal(uiActionForCommand({ type: 'trade', action: { type: 'stash', inventoryIndex: 0 } }), 'equip');
});

void test('a sale and a purchase each have a sound', (): void => {
  assert.ok(cuesForUi(audio, 'sold').length > 0);
  assert.ok(cuesForUi(audio, 'bought').length > 0);
});
