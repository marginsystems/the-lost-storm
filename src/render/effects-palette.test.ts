import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createColorCache } from './effects-palette.ts';

void test('the colour cache returns the same colour for the same hex and a new one for another', (): void => {
  const colorOf = createColorCache();
  const red = colorOf('#ff0000');
  assert.equal(colorOf('#ff0000'), red);
  assert.notEqual(colorOf('#00ff00'), red);
  assert.equal(red.getHex(), 0xff0000);
});
