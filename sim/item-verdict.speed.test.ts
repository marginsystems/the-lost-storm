import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, zoneOf } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import type { Content } from './content/types.ts';
import { emptyEquipment } from './items.ts';
import { itemVerdict, verdictParts } from './item-verdict.ts';
import type { Verdict, VerdictSubject } from './item-verdict.ts';
import { threatNear } from './threat.ts';
import type { ItemInstance } from './world/types.ts';

const content: Content = loadContent();
const charm: ItemInstance = { uid: 1, base: 'ember_charm', level: 67, rarity: 'rare', ledger: null, affixes: [{ affix: 'swift', value: 0.15 }] };

function swap(extra: number): Verdict {
  const subject: VerdictSubject = {
    level: 67, allocated: [], changes: {}, bar: [null, 'cleave', null, null, null, null],
    equipped: {
      ...emptyEquipment(), charm,
      hands: { ...charm, uid: 2, base: 'strapped_bracers', affixes: [{ affix: 'swift', value: extra }] },
    },
  };
  return must(itemVerdict(content, subject, threatNear(content, ['storm_eye'], zoneOf(content, 'storm_eye'), 67), { ...charm, uid: 3, affixes: [] }), 'charm verdict');
}

void test('a lost speed roll shows the effective change even below ten percent', (): void => {
  const verdict = swap(0.8);
  assert.ok(verdict.speed < 0 && verdict.speed > -0.1);
  assert.ok(verdictParts(verdict).some((line): boolean => line.includes('attack speed')));
  assert.ok(verdict.details?.lines.includes('Attack Speed 195% → 180%') === true);
});

void test('losing only excess speed reports the cap without a speed penalty', (): void => {
  const verdict = swap(1);
  assert.equal(verdict.speed, 0);
  assert.ok(verdict.maxed.includes('attackSpeed'));
});
