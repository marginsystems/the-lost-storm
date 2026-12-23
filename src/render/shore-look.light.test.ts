import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { SHORE_LIGHT, shoreLight } from './shore-look.ts';

const content: Content = loadContent();

void test('the storm light is still away where the shore first rises ahead of the hero, and full at the first steps on land', (): void => {
  const ahead: number | undefined = content.zones.get('between')?.void?.shore?.ahead;
  if (ahead === undefined) throw new Error('no shore');
  assert.equal(shoreLight(null), 0);
  assert.equal(shoreLight(-ahead), 0);
  assert.equal(shoreLight(SHORE_LIGHT.to), 1);
  const full: number = SHORE_LIGHT.to;
  assert.ok(full < 3);
});

void test('the light comes up without a step on the way in, and goes down the same way on the way back', (): void => {
  const stride: number = 0.1;
  let before: number = 0;
  for (let inland: number = SHORE_LIGHT.from; inland <= SHORE_LIGHT.to; inland += stride) {
    const now: number = shoreLight(inland);
    assert.ok(now >= before && now - before < 0.02, `${inland} jumps from ${before} to ${now}`);
    before = now;
  }
});
