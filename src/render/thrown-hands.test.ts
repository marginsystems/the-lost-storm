import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { BufferGeometry, Color, Mesh } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, MonsterDef, ZoneDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import { quarterHand } from './quarter-hand.ts';
import { handStandIns, throwsHands } from './thrown-hands.ts';

const content: Content = loadContent();

function monster(id: string): MonsterDef {
  return must(content.monsters.get(id), id);
}

function zone(id: string): ZoneDef {
  return must(content.zones.get(id), id);
}

function shape(root: Object3D): readonly string[] {
  const parts: string[] = [];
  root.traverse((part: Object3D): void => {
    const geometry: unknown = part instanceof Mesh ? part.geometry : null;
    if (geometry instanceof BufferGeometry) parts.push(geometry.type);
  });
  return parts;
}

void test('a boss throws clock hands when its look says so or when one of its phases uses a skill that does', (): void => {
  for (const id of ['ledger_keeper', 'timekeeper_gatekeeper', 'timekeeper_reclaimer']) assert.equal(throwsHands(monster(id)), true, id);
  for (const id of ['timekeeper_rank', 'timekeeper_marshal']) assert.equal(throwsHands(monster(id)), false, id);
});

void test('the areas whose boss throws clock hands prepare one whole hand behind the loading screen', (): void => {
  const whole: readonly string[] = shape(quarterHand(new Color(0xffffff)));
  for (const id of ['ledger_court', 'keepers_gate']) {
    const standIns: readonly Object3D[] = handStandIns(content, zone(id));
    assert.equal(standIns.length, 1, id);
    assert.deepEqual(standIns.flatMap(shape), whole, id);
  }
});

void test('an area where nothing throws a clock hand prepares none', (): void => {
  assert.deepEqual(handStandIns(content, zone('lava_depths')), []);
});

void test('a hand thrown as a support or as a last act counts as well as one thrown as an attack', (): void => {
  const plain: MonsterDef = monster('timekeeper_rank');
  assert.equal(throwsHands({ ...plain, support: 'ledger_line' }), true);
  assert.equal(throwsHands({ ...plain, deathSkill: 'ledger_hands' }), true);
  const boss: MonsterDef = monster('ledger_keeper');
  const quiet = must(boss.boss, 'boss');
  const phase = { ...must(quiet.phases[0], 'phase'), measure: [], skills: [], opener: null, support: null };
  const calm: MonsterDef = { ...boss, support: null, deathSkill: null };
  assert.equal(throwsHands({ ...calm, boss: { ...quiet, phases: [phase] } }), false);
  assert.equal(throwsHands({ ...calm, boss: { ...quiet, phases: [{ ...phase, support: 'ledger_line' }] } }), true);
});
