import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content/content.ts';
import type { Content, ItemBaseDef, ItemSlot, ResistanceRules } from './content/types.ts';
import { emptyEquipment } from './items.ts';
import { armourReduction, computeStats } from './stats.ts';
import type { Equipment } from './world/types.ts';

const content: Content = loadContent();
const rules: ResistanceRules = content.player.resistance;
const ARMOURED: readonly ItemSlot[] = ['head', 'chest', 'hands', 'legs', 'feet'];

interface PlateRow {
  readonly level: number;
  readonly before: number;
  readonly after: number;
}

const PLATE: readonly PlateRow[] = [
  { level: 10, before: 0.709, after: 0.709 },
  { level: 30, before: 0.75, after: 0.782 },
  { level: 50, before: 0.75, after: 0.773 },
];

const CURVE = { early: [15, 44, 100, 170, 250, 300], earlyLevels: [1, 5, 10, 15], rowDrift: 0.02, oldHalf: 100, oldCap: 0.75, platedRoll: 13, platedPieces: 2, platedGain: 0.01 } as const;

function heaviest(slot: ItemSlot, level: number): ItemBaseDef | null {
  let best: ItemBaseDef | null = null;
  for (const base of content.itemBases.values()) {
    const plain: boolean = base.slot === slot && base.power === null && base.dropWeight > 0 && base.minLevel <= level;
    if (plain && (best === null || base.minLevel > best.minLevel)) best = base;
  }
  return best;
}

function plateAt(level: number): number {
  const equipped: Equipment = emptyEquipment();
  for (const slot of ARMOURED) {
    const base: ItemBaseDef | null = heaviest(slot, level);
    if (base !== null) equipped[slot] = { uid: 1, base: base.id, rarity: 'common', level, affixes: [], ledger: null };
  }
  return computeStats(content, level, equipped, []).armour;
}

function platedAt(level: number): number {
  const plated = content.affixes.get('plated');
  assert.ok(plated !== undefined);
  return plateAt(level) + CURVE.platedPieces * CURVE.platedRoll * (1 + plated.perLevel * (level - 1));
}

function oldReduction(armour: number): number {
  return Math.min(CURVE.oldCap, armour / (armour + CURVE.oldHalf));
}

void test('a plain plate set at its own level keeps at least the share it kept before, and past level 15 no longer sits on a cap', (): void => {
  for (const row of PLATE) {
    const armour: number = plateAt(row.level);
    const after: number = armourReduction(armour, rules, row.level);
    assert.ok(Math.abs(oldReduction(armour) - row.before) < CURVE.rowDrift, `level ${row.level} before ${oldReduction(armour)}`);
    assert.ok(Math.abs(after - row.after) < CURVE.rowDrift, `level ${row.level} after ${after}`);
    assert.ok(after >= row.before - CURVE.rowDrift, `level ${row.level} fell from ${row.before} to ${after}`);
    assert.ok(after < rules.armourCap);
  }
});

void test('armour rolled on top of a plate set still cuts more at every level', (): void => {
  for (const row of PLATE) {
    const plain: number = armourReduction(plateAt(row.level), rules, row.level);
    const plated: number = armourReduction(platedAt(row.level), rules, row.level);
    assert.ok(plated > plain + CURVE.platedGain, `level ${row.level}: ${plain} to ${plated}`);
  }
});

void test('the early game is unchanged: up to level 15 and up to the knee armour cuts exactly what it always did', (): void => {
  assert.equal(rules.armourScale.at, CURVE.oldHalf);
  assert.equal(rules.armourKnee, CURVE.oldCap);
  for (const level of CURVE.earlyLevels) {
    for (const armour of CURVE.early) assert.ok(Math.abs(armourReduction(armour, rules, level) - oldReduction(armour)) < 1e-12, `${armour} armour at level ${level}`);
  }
});

void test('past the knee every point still counts, each a little less, and the cut never reaches its ceiling', (): void => {
  const knee: number = armourReduction(300, rules, 1);
  assert.ok(Math.abs(knee - rules.armourKnee) < 1e-12);
  const steps: number[] = [300, 301, 600, 1200, 2400, 4800].map((armour: number): number => armourReduction(armour, rules, 1));
  for (let at: number = 1; at < steps.length; at += 1) assert.ok((steps[at] ?? 0) > (steps[at - 1] ?? 1));
  assert.ok(Math.abs((steps[1] ?? 0) - knee - (1 - rules.armourKnee) ** 2 / CURVE.oldHalf) < 1e-5, 'the tail starts at the slope the curve had');
  assert.ok(armourReduction(1e9, rules, 60) < rules.armourCap);
});

void test('a stronger foe cuts through more of the same armour', (): void => {
  assert.equal(armourReduction(500, rules, 1), armourReduction(500, rules, rules.armourScale.from));
  assert.ok(armourReduction(500, rules, 50) < armourReduction(500, rules, 30));
  assert.ok(armourReduction(500, rules, 30) < armourReduction(500, rules, rules.armourScale.from));
  for (const level of [10, 30, 50, 60]) assert.ok(armourReduction(4000, rules, level) > armourReduction(2000, rules, level));
});
