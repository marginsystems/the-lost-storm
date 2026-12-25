import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import type { World } from '../../sim/world/types.ts';
import { worldIn, zoneOf } from '../../test/support.ts';
import { createEchoBodies } from './echo-bodies.ts';
import type { EchoBodies } from './echo-bodies.ts';
import type { FramePacer } from './paced-work.ts';

const CONTENT: Content = loadContent();
const HALL: ZoneDef = zoneOf(CONTENT, 'hall_of_time');
const PACER: FramePacer = { now: (): number => 0, next: (): Promise<void> => Promise.resolve() };

function counting(): { readonly bodies: EchoBodies; readonly asked: string[] } {
  const asked: string[] = [];
  const bodies: EchoBodies = createEchoBodies(({ def }): null => {
    asked.push(def.id);
    return null;
  });
  return { bodies, asked };
}

void test('the figures of an area can be made from the mist before it, the ones the hero then meets there', async (): Promise<void> => {
  const ahead = counting();
  const mist: World = worldIn(CONTENT, 'between', 1);
  const none: readonly Object3D[] = await ahead.bodies.prepare(mist, PACER);
  assert.deepEqual([none, ahead.asked], [[], []]);
  await ahead.bodies.prepare(mist, PACER, HALL);
  const there = counting();
  await there.bodies.prepare(worldIn(CONTENT, 'hall_of_time', 1), PACER);
  assert.ok(there.asked.length > 0);
  assert.deepEqual(ahead.asked, there.asked);
});
