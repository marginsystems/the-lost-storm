import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stillColor, stillMix } from './moment-view.ts';

const DARKEST_SHARE = 0.25;

function brightness(part: 'props' | 'ground'): number {
  const color = stillColor(part);
  return color.r * 0.2126 + color.g * 0.7152 + color.b * 0.0722;
}

void test('the ground of a frozen memory is far darker than the pale figures on it', (): void => {
  assert.ok(brightness('ground') < brightness('props') * DARKEST_SHARE);
  assert.ok(stillMix('ground', 0) > stillMix('props', 0));
});

void test('ground and props both lose the frozen look as the memory wakes', (): void => {
  for (const part of ['props', 'ground'] as const) {
    assert.ok(stillMix(part, 0.5) < stillMix(part, 0));
    assert.equal(stillMix(part, 1), 0);
  }
});
