import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../content/content.ts';
import type { MonsterScaling } from '../content/types.ts';
import { monsterScale } from './monster-scale.ts';
import type { MonsterScale } from './monster-scale.ts';

const scaling: MonsterScaling = loadContent().world.scaling;

const CLIMB = { from: 5, cave: 10, to: 20, steepestStep: 1.4, caveTimes: 4 } as const;

void test('no level on the way to twenty makes a monster hit more than two fifths harder than the level before', (): void => {
  for (let level: number = CLIMB.from + 1; level <= CLIMB.to; level += 1) {
    const step: number = monsterScale(scaling, level).damage / monsterScale(scaling, level - 1).damage;
    assert.ok(step <= CLIMB.steepestStep, `level ${level} hits ${step.toFixed(2)} times as hard as level ${level - 1}`);
  }
});

void test('a monster of the first cave hits and lasts at most four times what it did at level five', (): void => {
  const early: MonsterScale = monsterScale(scaling, CLIMB.from);
  const cave: MonsterScale = monsterScale(scaling, CLIMB.cave);
  assert.ok(cave.damage <= early.damage * CLIMB.caveTimes, `hits ${(cave.damage / early.damage).toFixed(2)} times as hard`);
  assert.ok(cave.life <= early.life * CLIMB.caveTimes, `lasts ${(cave.life / early.life).toFixed(2)} times as long`);
});
