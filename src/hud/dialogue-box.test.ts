import assert from 'node:assert/strict';
import test from 'node:test';
import { autoAdvanceDelayMs, dialogueHint, skipsVoice } from './dialogue-box.ts';

void test('the dialogue hint says click on a desk and tap on a phone', (): void => {
  assert.equal(dialogueHint(false, false), 'Click to continue');
  assert.equal(dialogueHint(true, false), 'Click to close');
  assert.equal(dialogueHint(false, true), 'Tap to continue');
  assert.equal(dialogueHint(true, true), 'Tap to close');
});

void test('closing a talk on purpose fades the line, and a talk broken off by walking, a hit or a new zone lets the line finish', (): void => {
  const closed = { type: 'dialogue_closed', npcId: 1, npc: 'warden_guide', talk: 'warden_first', replay: false, heroes: [1] } as const;
  assert.equal(skipsVoice({ ...closed, finished: true }), true);
  assert.equal(skipsVoice({ ...closed, finished: false }), false);
});

void test('voiced lines pause briefly before advancing and silent lines wait for reading time', (): void => {
  assert.equal(autoAdvanceDelayMs('Oh. Is it lit?', 1800), 450);
  const silentShort: number = autoAdvanceDelayMs('Short.', 0);
  const silentLong: number = autoAdvanceDelayMs('A much longer sentence that gives the player plenty of time to read before it advances.', 0);
  assert.ok(silentShort >= 2200);
  assert.ok(silentLong > silentShort);
});
