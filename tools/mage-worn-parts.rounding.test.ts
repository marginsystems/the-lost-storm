import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../test/support.ts';
import { byteWeights, roundedWeights } from './mage-worn-parts.ts';

const FINEST: number = 1 / 256;

void test('rounding the hold of a corner never lets it add up to more or less than one', (): void => {
  const held: readonly number[] = [0.3333, 0.3333, 0.3334, 0, 0.7012, 0.2009, 0.0601, 0.0378, 1, 0, 0, 0, 0.4999, 0.5001, 0, 0];
  const fine: Float32Array = roundedWeights(held);
  assert.equal(fine.length, held.length);
  for (let first: number = 0; first < fine.length; first += 4) assert.equal(fine.slice(first, first + 4).reduce((sum: number, share: number): number => sum + share, 0), 1);
  for (const [slot, share] of held.entries()) {
    const now: number = must(fine[slot], 'share');
    assert.ok(Math.abs(now - share) < FINEST * 2, `${share} became ${now}`);
    assert.ok(Number.isInteger(now / FINEST));
    if (share === 0) assert.equal(now, 0);
  }
});

void test('a hold stored in bytes adds up to a full byte, and the strongest joint takes what is left over', (): void => {
  for (const held of [[0.3333, 0.3333, 0.3334, 0], [0.7012, 0.2009, 0.0601, 0.0378], [1, 0, 0, 0], [0.4999, 0.5001, 0, 0], [0.25, 0.25, 0.25, 0.25]]) {
    const bytes: readonly number[] = byteWeights(held).map((share: number): number => share * 255);
    assert.ok(Math.abs(bytes.reduce((sum: number, byte: number): number => sum + byte, 0) - 255) < 1e-9);
    for (const [slot, byte] of bytes.entries()) {
      assert.ok(Math.abs(byte - Math.round(byte)) < 1e-9 && byte >= 0);
      assert.ok(Math.abs(byte - must(held[slot], 'share') * 255) < 2, `${held[slot]} became ${byte}`);
    }
  }
});
