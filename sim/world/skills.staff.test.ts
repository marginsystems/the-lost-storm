import assert from 'node:assert/strict';
import { test } from 'node:test';
import { damageTo, dummy, offset, run, shapeArena, shapeSkill } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import { resolveSkill } from '../stats.ts';

void test('Spell Strike arcs four times with falling damage and never repeats a target', (): void => {
  const world = shapeArena(['spell_strike']);
  world.player.stats = { ...world.player.stats, damageMin: 100, damageMax: 100 };
  const enemies = [2, 3, 4, 5, 6, 7].map((x) => dummy(world, offset(x, 0)));
  const first = must(enemies[0], 'first');
  const events = run(world, 0.6, [{ type: 'skill', slot: 0, aim: first.pos, targetId: first.id }]);
  const hits = enemies.map((enemy): number[] => damageTo(events, enemy.id));
  assert.deepEqual(hits.map((amounts): number => amounts.length), [1, 1, 1, 1, 1, 0]);
  let previous: number = Infinity;
  for (const amounts of hits.slice(0, 5)) {
    const hit = must(amounts[0], 'chain hit');
    assert.ok(hit > 0 && hit < previous);
    previous = hit;
  }
});

void test('level damage applies once to Spell Strike and leaves crossbow shots unchanged', (): void => {
  const world = shapeArena([]);
  for (const id of ['spell_strike', 'quarrel_fan', 'quarrel']) {
    const skill = shapeSkill(id);
    const resolved = resolveSkill(world.content, skill, [], [], [], null, {}, 20);
    const gain: number = id === 'spell_strike' ? must(skill.damage.flatPerLevel, id) * 19 : 0;
    assert.equal(resolved.damage.flatMin, skill.damage.flatMin + gain);
    assert.equal(resolved.damage.flatMax, skill.damage.flatMax + gain);
    assert.equal(resolved.damage.weaponPercent, skill.damage.weaponPercent);
  }
  const staff = shapeSkill('spell_strike');
  for (const level of [1, 8, 20, 50, 80]) {
    const resolved = resolveSkill(world.content, staff, [], [], [], null, {}, level);
    const bonus: number = 13 * (level - 1) * Math.min(1, level / 20);
    assert.equal(resolved.damage.flatMin, staff.damage.flatMin + bonus);
    assert.equal(resolved.damage.flatMax, staff.damage.flatMax + bonus);
  }
  const lance = shapeSkill('storm_bolt_lance');
  assert.ok(lance.damage.weaponPercent > shapeSkill('spell_strike').damage.weaponPercent);
  assert.ok(lance.cooldown > shapeSkill('storm_bolt').cooldown);
});

void test('Fanned Quarrel reaches the second rank and stops before the third', (): void => {
  const world = shapeArena(['quarrel_fan']);
  const first = dummy(world, offset(4, 0));
  const second = dummy(world, offset(6, 0));
  const third = dummy(world, offset(8, 0));
  const events = run(world, 0.6, [{ type: 'skill', slot: 0, aim: first.pos, targetId: first.id }]);
  assert.ok(damageTo(events, first.id).length > 0);
  assert.equal(damageTo(events, second.id).length, 1);
  assert.equal(damageTo(events, third.id).length, 0);
});

void test('a point-blank fan cannot stack all five bolts on one target', (): void => {
  const world = shapeArena(['quarrel_fan']);
  const target = dummy(world, offset(1.4, 0));
  const events = run(world, 0.6, [{ type: 'skill', slot: 0, aim: target.pos, targetId: target.id }]);
  assert.equal(damageTo(events, target.id).length, 1);
});
