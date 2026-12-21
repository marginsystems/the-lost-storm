import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color } from 'three';
import { stormTint } from './void-tint.ts';

void test('a shade goes from its calm colour to its storm colour and back', (): void => {
  const shown: Color = new Color(0xffffff);
  const tint: (amount: number) => void = stormTint([{ shown, calm: 0xffffff, storm: 0x202830 }]);
  tint(1);
  assert.equal(shown.getHex(), 0x202830);
  tint(0);
  assert.equal(shown.getHex(), 0xffffff);
});
