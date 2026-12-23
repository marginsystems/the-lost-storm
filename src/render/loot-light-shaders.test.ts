import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LIGHT_SHAPE } from './loot-light-shaders.ts';

const { moteThin, moteLong, moteShare, moteWhite }: Readonly<Record<'moteThin' | 'moteLong' | 'moteShare' | 'moteWhite', number>> = LIGHT_SHAPE;

void test('the sparks over a drop are slim and keep the colour of the item instead of burning out to white dots', (): void => {
  assert.ok(moteThin > moteLong * 2);
  assert.ok(moteShare < 1.5);
  assert.ok(moteWhite < 0.25);
});
