import assert from 'node:assert/strict';
import test from 'node:test';
import { autoAdvanceDelayMs, dialogueHint } from './dialogue-box.ts';

void test('the dialogue hint says click on a desk and tap on a phone', (): void => {
  assert.equal(dialogueHint(false, false), 'Click to continue');
  assert.equal(dialogueHint(true, false), 'Click to close');
  assert.equal(dialogueHint(false, true), 'Tap to continue');
  assert.equal(dialogueHint(true, true), 'Tap to close');
});

void test('voiced lines pause briefly before advancing and silent lines wait for reading time', (): void => {
  assert.equal(autoAdvanceDelayMs('Oh. Is it lit?', 1800), 180);
  const silentShort: number = autoAdvanceDelayMs('Short.', 0);
  const silentLong: number = autoAdvanceDelayMs('A much longer sentence that gives the player plenty of time to read before it advances.', 0);
  assert.ok(silentShort >= 2200);
  assert.ok(silentLong > silentShort);
});
