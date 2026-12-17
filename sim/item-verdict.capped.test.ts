import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, zoneOf } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import type { Content, StatBlock, StatCap } from './content/types.ts';
import { emptyEquipment, itemLines } from './items.ts';
import type { ItemLine } from './items.ts';
import { itemVerdict, maxedStats, verdictNote, verdictParts } from './item-verdict.ts';
import type { StatReading, Verdict, VerdictSubject } from './item-verdict.ts';
import { armourReduction, computeStats, uncappedStats } from './stats.ts';
import type { Threat } from './threat.ts';
import { threatNear } from './threat.ts';
import type { Equipment, ItemInstance } from './world/types.ts';

const content: Content = loadContent();

function item(uid: number, base: string, rarity: string, level: number, affixes: ItemInstance['affixes']): ItemInstance {
  return { uid, base, rarity, level, affixes, ledger: null };
}

const stalwart: ItemInstance = item(1, 'stormrunner_boots', 'rare', 34, [{ affix: 'stalwart', value: 108 }, { affix: 'bastioned', value: 79 }, { affix: 'hearthwarm', value: 0.25 }]);
const bastioned: ItemInstance = item(2, 'stormrunner_boots', 'rare', 49, [{ affix: 'hearthwarm', value: 0.29 }, { affix: 'fleet', value: 0.08 }, { affix: 'bastioned', value: 105 }, { affix: 'grounded', value: 0.32 }]);
const millwheel: ItemInstance = item(3, 'the_millwheel', 'stormtouched', 41, [{ affix: 'keen', value: 0.04 }, { affix: 'jagged', value: 12 }, { affix: 'swift', value: 0.16 }]);
const bar: VerdictSubject['bar'] = [null, 'cleave', 'storm_bolt', 'downdraught', 'squall', 'dodge_roll'];
const swiftNodes: string[] = ['riptide', 'maelstrom_still_centre', 'maelstrom_spindrift', 'maelstrom_spindle'];

const armoured: Equipment = {
  ...emptyEquipment(),
  weapon: millwheel,
  head: item(4, 'visored_bascinet', 'rare', 44, [{ affix: 'bastioned', value: 100 }, { affix: 'mending', value: 7 }]),
  chest: item(5, 'citadel_plate', 'rare', 44, [{ affix: 'thriving', value: 0.14 }, { affix: 'hearthwarm', value: 0.25 }, { affix: 'bastioned', value: 150 }]),
  hands: item(6, 'grinders_bracers', 'stormtouched', 33, [{ affix: 'ruinous', value: 0.19 }, { affix: 'swift', value: 0.1 }, { affix: 'sturdy', value: 0.23 }]),
  legs: item(7, 'gyre_stitched_breeches', 'stormtouched', 44, [{ affix: 'grounded', value: 0.12 }, { affix: 'mending', value: 4.8 }, { affix: 'sturdy', value: 0.23 }]),
  feet: stalwart,
  charm: item(8, 'thunderstone_charm', 'rare', 40, [{ affix: 'cruel', value: 0.29 }, { affix: 'hale', value: 60 }]),
};

const LEVEL: number = 56;
const stormEye: Threat = threatNear(content, ['storm_eye'], zoneOf(content, 'storm_eye'), LEVEL);

function texts(boots: ItemInstance): readonly string[] {
  return itemLines(content, boots).map((line: ItemLine): string => line.text);
}

function verdictOf(subject: VerdictSubject): Verdict {
  return must(itemVerdict(content, subject, stormEye, bastioned), 'verdict');
}

function reading(stats: Partial<StatBlock>, raw: Partial<StatBlock>): StatReading {
  const base: StatBlock = computeStats(content, 1, emptyEquipment(), []);
  return { held: { ...base, ...stats }, raw: { ...base, ...stats, ...raw } };
}

void test('the owner pair: the Bastioned boots roll the lines the owner saw against the Stalwart pair', (): void => {
  assert.deepEqual(texts(stalwart), ['+79 Maximum Life', '+67 Armour', '+20% Movement Speed', '+108 Maximum Life', '+79 Armour', '+25% Frost Resistance']);
  assert.deepEqual(texts(bastioned), ['+108 Maximum Life', '+93 Armour', '+21% Movement Speed', '+105 Armour', '+32% Storm Resistance', '+29% Frost Resistance', '+8% Movement Speed']);
});

void test('the owner pair on a heavily armoured hero: the armour still counts and only speed is named as capped', (): void => {
  const subject: VerdictSubject = { level: LEVEL, equipped: armoured, allocated: swiftNodes, bar, changes: {} };
  const stats: StatBlock = computeStats(content, LEVEL, armoured, swiftNodes);
  const raw: StatBlock = uncappedStats(content, LEVEL, armoured, swiftNodes);
  const swapped: StatBlock = computeStats(content, LEVEL, { ...armoured, feet: bastioned }, swiftNodes);
  assert.ok(stats.armour > 2000, `armour ${stats.armour}`);
  assert.ok(armourReduction(swapped.armour, content.player.resistance, LEVEL) > armourReduction(stats.armour, content.player.resistance, LEVEL));
  assert.ok(raw.moveSpeed > stats.moveSpeed, 'movement speed is held at its cap');
  const verdict: Verdict = verdictOf(subject);
  assert.equal(verdict.kind, 'same');
  assert.deepEqual(verdict.maxed, ['moveSpeed']);
  assert.deepEqual(verdictParts(verdict), ['+2% toughness against storm and frost']);
  assert.equal(verdictNote(verdict), 'Storm and frost hit hardest here · Movement speed already capped');
});

void test('the owner pair on a hero below every cap reads as an upgrade', (): void => {
  const subject: VerdictSubject = { level: LEVEL, equipped: { ...emptyEquipment(), weapon: millwheel, feet: stalwart }, allocated: [], bar, changes: {} };
  const verdict: Verdict = verdictOf(subject);
  assert.equal(verdict.kind, 'better');
  assert.deepEqual(verdict.maxed, []);
  assert.ok(verdict.toughness > 0.2, `toughness ${verdict.toughness}`);
  assert.ok(verdict.move > 0.05, `move ${verdict.move}`);
  assert.equal(verdictNote(verdict), 'Storm and frost hit hardest here');
});

void test('a stat counts as capped only when the item raises it and its worth does not move, and armour never caps', (): void => {
  const cap: number = must(content.player.caps.find((entry: StatCap): boolean => entry.stat === 'moveSpeed'), 'move cap').max;
  assert.deepEqual(maxedStats(content, reading({ armour: 2000, moveSpeed: cap }, { moveSpeed: cap + 1 }), reading({ armour: 2100, moveSpeed: cap }, { moveSpeed: cap + 2 })), ['moveSpeed']);
  assert.deepEqual(maxedStats(content, reading({ armour: 20000 }, {}), reading({ armour: 40000 }, {})), []);
  assert.deepEqual(maxedStats(content, reading({ armour: 100, moveSpeed: cap - 1 }, {}), reading({ armour: 150, moveSpeed: cap - 0.5 }, {})), []);
  assert.deepEqual(maxedStats(content, reading({ armour: 2000, moveSpeed: cap }, { moveSpeed: cap + 2 }), reading({ armour: 1900, moveSpeed: cap }, { moveSpeed: cap + 1 })), []);
  assert.deepEqual(maxedStats(content, reading({ armour: 299, moveSpeed: cap - 0.0005 }, {}), reading({ armour: 300, moveSpeed: cap }, { moveSpeed: cap + 0.5 })), []);
});
