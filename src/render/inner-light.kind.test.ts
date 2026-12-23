import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { InnerLight } from '../../sim/content/rig-types.ts';
import type { Content, MonsterDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import { litWith } from './inner-light.ts';

const EMBER: InnerLight = { color: '#ff6a24', paint: [1, 0, 0], strength: 1, core: 1, coreGain: 1, from: 0, full: 1, low: 0, high: 1 };
const NEAR: number = 0.12;

function hueOf(color: string): number {
  return new Color(color).getHSL({ h: 0, s: 0, l: 0 }).h;
}

function shines(content: Content, id: string): number {
  const def: MonsterDef = must(content.monsters.get(id), id);
  return hueOf(must(litWith(content.rigs.get(def.rig)?.private?.innerLight, def.innerColor), 'inner light').color);
}

void test('a monster keeps the light of its body unless it names its own', (): void => {
  assert.equal(litWith(EMBER, undefined), EMBER);
  assert.deepEqual(litWith(EMBER, '#4dffb0'), { ...EMBER, color: '#4dffb0' });
  assert.equal(litWith(undefined, '#4dffb0'), undefined);
});

void test('the healer shines in the colour of her healing, and the thrower who shares her body does not', (): void => {
  const content: Content = loadContent();
  const healing: number = hueOf(must(content.skills.get('echo_healing_pulse'), 'heal').vfx.color);
  assert.ok(Math.abs(shines(content, 'echo_healer') - healing) < NEAR);
  assert.ok(Math.abs(shines(content, 'split_thrower') - healing) > NEAR * 2);
});
