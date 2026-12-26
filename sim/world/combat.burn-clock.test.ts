import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dummy, offset, shapeArena, shapeSkill } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import { placeArea } from './areas.ts';
import { stepBurns } from './burn.ts';
import { burnTicks, ignite, offenceOf } from './combat.ts';
import { stepWorld } from './step.ts';
import type { Command } from './types.ts';

void test('refreshing a stronger burn keeps the next tick and restores duration without stacking', (): void => {
  const world = shapeArena(['cleave_firewheel']);
  const skill = shapeSkill('cleave_firewheel');
  const burn = must(skill.burn, 'burn');
  const target = dummy(world, offset(1, 0));
  const offence = offenceOf(world.player);
  ignite(world, offence, target, skill, 50);
  stepBurns(world, burn.tick * 1.75);
  const held = must(target.burn, 'pending tick');
  const left: number = held.tickLeft;
  const life: number = target.life;
  ignite(world, offence, target, skill, 100);
  assert.equal(target.burn, held);
  assert.equal(held.tickLeft, left);
  assert.equal(held.ticksLeft, burnTicks(skill));
  stepBurns(world, left);
  assert.equal(target.life, life - Math.round(100 * burn.share));
});

function spinningDamage(speed: number, hz: number): number {
  const world = shapeArena(['cleave_millwheel']);
  const hero = world.player;
  hero.wielding = 'blade';
  hero.stats = { ...hero.stats, damageMin: 100, damageMax: 100, critChance: 0, attackSpeed: speed, maxMana: 1000 };
  hero.mana = hero.stats.maxMana;
  placeArea(world, offenceOf(hero), shapeSkill('banked_fire'), offset(0, 0));
  const target = dummy(world, offset(1.2, 0));
  target.maxLife = 100000;
  target.life = target.maxLife;
  const start: Command[] = [{ type: 'hold', slot: 0, down: true }, { type: 'skill', slot: 0, aim: target.pos, targetId: target.id }];
  let ticks: number = 0;
  for (let frame: number = 0; frame < 6 * hz; frame += 1) {
    for (const event of stepWorld(world, frame === 0 ? start : [], 1 / hz)) {
      if (event.type === 'damage' && event.targetId === target.id && event.burn) ticks += 1;
    }
  }
  assert.ok(ticks >= 22 && ticks <= 24, speed + ' at ' + hz + ' Hz yielded ' + ticks + ' ticks');
  return target.maxLife - target.life;
}

for (const hz of [30, 60]) {
  void test('spinning faster than Banked Fire ticks sustains burn damage at ' + hz + ' Hz', (): void => {
    const amounts: number[] = [1.15, 1.3, 1.5].map((speed: number): number => spinningDamage(speed, hz));
    assert.deepEqual(amounts, amounts.toSorted((a: number, b: number): number => a - b));
  });
}
