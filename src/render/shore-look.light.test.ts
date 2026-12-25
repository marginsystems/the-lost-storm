import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { fillReach, SHORE_LIGHT, shoreEase, shoreLight, shoreReach } from './shore-look.ts';

const content: Content = loadContent();

void test('the storm light is still away where the shore first rises ahead of the hero, and full at the first steps on land', (): void => {
  const ahead: number | undefined = content.zones.get('between')?.void?.shore?.ahead;
  if (ahead === undefined) throw new Error('no shore');
  assert.equal(shoreLight(null), 0);
  assert.equal(shoreLight(-ahead), 0);
  const full: number = SHORE_LIGHT.to;
  assert.equal(shoreLight(full), 1);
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

void test('a shore that comes to a hero standing still fills in over time, without a step', (): void => {
  const dt: number = 1 / 60;
  const wanted: number = shoreReach(-1.5);
  let reach: number = 0;
  let before: number = 0;
  let spent: number = 0;
  while (reach < wanted) {
    reach = fillReach(reach, wanted, dt);
    const now: number = shoreEase(reach);
    assert.ok(now >= before && now - before < 0.02, `${spent} jumps from ${before} to ${now}`);
    before = now;
    spent += dt;
  }
  assert.equal(before, shoreLight(-1.5));
  assert.ok(spent > 0.8 && spent < SHORE_LIGHT.fillSeconds, String(spent));
});

void test('the light keeps up with a running hero, and a new arrival has it at once', (): void => {
  const dt: number = 1 / 60;
  let reach: number = 0;
  for (let inland: number = SHORE_LIGHT.from; inland <= SHORE_LIGHT.to; inland += 6 * dt) {
    reach = fillReach(reach, shoreReach(inland), dt);
    assert.equal(reach, shoreReach(inland));
  }
  assert.equal(fillReach(null, 1, dt), 1);
  assert.equal(fillReach(1, 0, 0), 1);
});
