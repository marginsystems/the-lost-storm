import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import { ITEM_SLOTS } from '../content/types.ts';
import { emptyEquipment } from '../items.ts';
import { canAllocate } from '../progression.ts';
import { emptyRun } from '../world/run-state.ts';
import type { ItemInstance } from '../world/types.ts';
import { auditGear, auditSteps } from './audit.ts';
import type { FullPlan, GearAudit } from './audit.ts';
import { slotQuarries } from './hunt.ts';
import type { LineWorth, Quarry } from './hunt.ts';
import type { Swap } from './owned.ts';
import { gainOf, openBench } from './scale.ts';
import type { Aim, AuditSubject, Bench } from './scale.ts';

const content: Content = loadContent();
let uid: number = 1;

function item(base: string, level: number, rarity: string = 'rare', affixes: ItemInstance['affixes'] = []): ItemInstance {
  uid += 1;
  return { uid, base, rarity, level, affixes, ledger: null };
}

function subject(change: Partial<AuditSubject> = {}): AuditSubject {
  return {
    level: 40,
    equipped: { ...emptyEquipment(), weapon: item('stormsteel_sword', 20), chest: item('cairnheart_plate', 20) },
    allocated: [],
    bar: ['cleave', null, null, null, null, 'dodge_roll'],
    changes: {},
    flags: {},
    run: emptyRun(),
    inventory: [],
    satchel: [],
    stash: [],
    skillPoints: 0,
    visited: ['under_hall'],
    zone: 'hideout',
    ...change,
  };
}

function millwheelHero(change: Partial<AuditSubject> = {}): AuditSubject {
  return subject({
    level: 72,
    equipped: { ...emptyEquipment(), weapon: item('the_millwheel', 41, 'stormtouched'), chest: item('cairnheart_plate', 60) },
    run: { ...emptyRun(), last: { zone: 'first_margin', depth: 37, pins: [] }, bestDepth: 36, clears: 40, temper: { edge: 0, ward: 0, pace: 0, fortune: 0 } },
    visited: ['under_hall', 'first_margin'],
    ...change,
  });
}

function planOf(audit: GearAudit, aim: Aim): FullPlan {
  return must(audit.plans.find((plan: FullPlan): boolean => plan.aim === aim), aim);
}

function lineOf(audit: GearAudit, id: string): LineWorth {
  return must(audit.lines.find((line: LineWorth): boolean => line.affix.id === id), id);
}

void test('a stronger weapon lying in the stash is named, with where it lies and what it replaces', (): void => {
  const better: ItemInstance = item('stormsteel_sword', 40);
  const hero: AuditSubject = subject({ stash: [null, better], inventory: [item('stormsteel_sword', 5)] });
  const plan: FullPlan = planOf(auditGear(content, hero), 'balanced');
  const swap: Swap = must(plan.swaps[0], 'swap');
  assert.equal(plan.swaps.length, 1);
  assert.equal(swap.item, better);
  assert.equal(swap.kept, 'stash');
  assert.equal(swap.replaces, hero.equipped.weapon);
  assert.ok(swap.gain.damage > 0.2);
  assert.ok(plan.gain.damage > 0.2);
});

void test('nothing is recommended when what is worn is already the best of what is owned', (): void => {
  const audit: GearAudit = auditGear(content, subject({ stash: [item('stormsteel_sword', 5), item('cairnheart_plate', 4)] }));
  for (const plan of audit.plans) assert.deepEqual(plan.swaps, [], plan.aim);
});

void test('a weapon that would end the main skill is kept out of every plan and listed as another way to play', (): void => {
  const bow: ItemInstance = item('gale_repeater', 80);
  const plain: ItemInstance = item('stormglass_longsword', 80);
  const wheel: ItemInstance = item('the_unbroken_wheel', 60, 'stormtouched');
  const audit: GearAudit = auditGear(content, millwheelHero({ stash: [bow, plain, wheel] }));
  for (const plan of audit.plans) assert.ok(!plan.swaps.some((swap: Swap): boolean => swap.item === bow || swap.item === plain), plan.aim);
  assert.equal(planOf(audit, 'damage').swaps[0]?.item, wheel);
  assert.deepEqual(audit.otherStyles.map((entry): ItemInstance => entry.item), [bow, plain]);
});

void test('unidentified gear is counted where it lies and never scored', (): void => {
  const veiled: ItemInstance = { ...item('stormsteel_sword', 80), unidentified: true };
  const audit: GearAudit = auditGear(content, subject({ inventory: [veiled, { ...veiled, uid: 9001, level: 60 }], satchel: [{ ...veiled, uid: 9002, level: 33 }] }));
  assert.deepEqual(audit.unread, [{ kept: 'bag', count: 2, highest: 80 }, { kept: 'satchel', count: 1, highest: 33 }]);
  assert.deepEqual(audit.owned, []);
  assert.deepEqual(planOf(audit, 'damage').swaps, []);
});

void test('a plan never wears more Legendary items than the game allows', (): void => {
  const powered = [...content.itemBases.values()].filter((base): boolean => base.power !== null && base.slot !== null && base.slot !== 'weapon');
  const audit: GearAudit = auditGear(content, millwheelHero({ stash: powered.map((base): ItemInstance => item(base.id, 80, 'stormtouched')) }));
  const limit: number = must(must(content.rarities.find((rarity): boolean => rarity.id === 'stormtouched'), 'legendary').wornLimit, 'limit');
  for (const plan of audit.plans) {
    assert.ok(plan.swaps.length > 0, plan.aim);
    assert.ok(ITEM_SLOTS.filter((slot): boolean => plan.equipped[slot]?.rarity === 'stormtouched').length <= limit, plan.aim);
  }
});

void test('spare skill points go to places that can be taken in that order', (): void => {
  const hero: AuditSubject = subject({ skillPoints: 5 });
  const audit: GearAudit = auditGear(content, hero);
  assert.equal(audit.points.unspent, 5);
  assert.ok(audit.points.places.length > 0 && audit.points.places.length <= 5);
  const held: string[] = [];
  for (const node of audit.points.places) {
    assert.ok(canAllocate(content, held, 1, node.id), node.id);
    held.push(node.id);
  }
  assert.ok((1 + audit.points.gain.damage) * (1 + audit.points.gain.toughness) > 1);
  assert.deepEqual(auditGear(content, subject()).points.places, []);
});

void test('Descent marks leave Pace once attack speed is past its cap, and never exceed what was earned', (): void => {
  const quick: ItemInstance['affixes'] = [{ affix: 'swift', value: 1.5 }];
  const equipped = { ...emptyEquipment(), weapon: item('the_millwheel', 80, 'stormtouched', quick) };
  const run = { ...must(millwheelHero().run, 'run'), temper: { edge: 10, ward: 0, pace: 10, fortune: 0 } };
  const { marks } = auditGear(content, millwheelHero({ equipped, run }));
  assert.equal(marks.unspent, 10);
  assert.equal(marks.best.ward, 10);
  assert.equal(marks.best.pace, 0);
  assert.ok(marks.gain.toughness > 0);
  assert.ok(marks.best.edge + marks.best.ward + marks.best.pace + marks.best.fortune <= content.runTable.temper.maxMarks);
});

void test('a stat past its cap makes its line worthless, and a line that still counts is worth more', (): void => {
  const audit: GearAudit = auditGear(content, millwheelHero({ equipped: { ...emptyEquipment(), weapon: item('the_millwheel', 80, 'stormtouched', [{ affix: 'keen', value: 0.9 }]) } }));
  assert.equal(lineOf(audit, 'keen').gain.damage, 0);
  assert.ok(lineOf(audit, 'deadly').gain.damage > 0.05);
  assert.ok(audit.stacked.critChance > audit.now.stats.critChance);
});

void test('a line is worth the same wherever it is worn, so one number stands for every slot it can roll on', (): void => {
  const hero: AuditSubject = millwheelHero({ equipped: { ...emptyEquipment(), weapon: item('the_millwheel', 80, 'stormtouched'), hands: item('grinders_bracers', 60, 'stormtouched'), charm: item('gilded_token', 70, 'magic') } });
  const bench: Bench = openBench(content, hero);
  const deadly: LineWorth = lineOf(auditGear(content, hero), 'deadly');
  assert.deepEqual(deadly.slots, ['weapon', 'hands', 'charm']);
  for (const slot of deadly.slots) {
    const worn: ItemInstance = must(hero.equipped[slot], slot);
    const equipped = { ...hero.equipped, [slot]: { ...worn, affixes: [{ affix: 'deadly', value: deadly.value }] } };
    assert.ok(Math.abs(gainOf(bench.worth({ equipped }), bench.now).damage - deadly.gain.damage) < 1e-9, slot);
  }
});

void test('the audit judges a Descent hero where they last ran and a story hero where the story has them', (): void => {
  const deep: GearAudit = auditGear(content, millwheelHero());
  assert.equal(deep.place.name, must(content.zones.get('first_margin'), 'zone').name);
  assert.equal(deep.place.depth, 37);
  assert.equal(deep.place.level, 80);
  assert.deepEqual(deep.drops, { level: 80, fromDepth: 11 });
  const story: GearAudit = auditGear(content, subject());
  assert.equal(story.place.depth, null);
  assert.equal(story.drops.fromDepth, null);
});

void test('the hunt keeps the main skill, names only places the hero has reached and is worth more with good lines', (): void => {
  const audit: GearAudit = auditGear(content, millwheelHero());
  const weapons: readonly Quarry[] = audit.quarries.filter((quarry: Quarry): boolean => quarry.slot === 'weapon');
  assert.deepEqual(weapons.map((quarry: Quarry): string => quarry.base.id).toSorted(), ['the_millwheel', 'the_unbroken_wheel']);
  for (const quarry of audit.quarries) {
    assert.ok((1 + quarry.gain.damage) * (1 + quarry.gain.toughness) >= (1 + quarry.bare.damage) * (1 + quarry.bare.toughness), quarry.base.id);
    assert.equal(new Set(quarry.lines.map((line): string => line.stat)).size, quarry.lines.length, `${quarry.base.id} has two lines of one stat, which never drops`);
    for (const area of quarry.areas) assert.ok(area.zones.includes('under_hall') || area.zones.includes('first_margin'), area.id);
  }
});

void test('a Rare charm worth hunting is judged with the built-in stats a fresh drop has', (): void => {
  const hero: AuditSubject = millwheelHero();
  const bench: Bench = openBench(content, hero);
  const level: number = 80;
  const base: string = 'ember_charm';
  const fresh: ItemInstance = item(base, level, 'rare', [{ affix: 'clear', value: 0, slotVersion: 1 }]);
  const quarry: Quarry | undefined = slotQuarries(bench, 'charm', level, 99).find((entry: Quarry): boolean => entry.base.id === base);
  assert.deepEqual(must(quarry, base).bare, gainOf(bench.worth({ equipped: { ...hero.equipped, charm: fresh } }), bench.now));
});

void test('a brand new hero with nothing can be audited', (): void => {
  const audit: GearAudit = auditGear(content, subject({ level: 1, equipped: emptyEquipment(), visited: [] }));
  assert.equal(audit.plans.length, 4);
  assert.deepEqual(audit.owned, []);
});

void test('the work comes in slices and changes nothing it reads', (): void => {
  const hero: AuditSubject = millwheelHero({ stash: [item('the_unbroken_wheel', 60, 'stormtouched')], skillPoints: 3 });
  const before: AuditSubject = structuredClone(hero);
  let slices: number = 0;
  const steps: Generator<void, GearAudit, void> = auditSteps(content, hero);
  while (steps.next().done !== true) slices += 1;
  assert.ok(slices >= 12);
  assert.deepEqual(hero, before);
});
