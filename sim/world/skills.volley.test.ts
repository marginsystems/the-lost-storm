import assert from 'node:assert/strict';
import { test } from 'node:test';
import { damageTo, dummy, offset, run, shapeArena, shapeSkill } from '../../test/shape-support.ts';
import { resolveSkill } from '../stats.ts';
import type { World } from './types.ts';

function forked(echo: boolean): World {
  const world = shapeArena(['storm_bolt']);
  const nodes = echo ? ['forked_bolt', 'twice_told_bolt'] : ['forked_bolt'];
  const bolt = resolveSkill(world.content, shapeSkill('storm_bolt'), nodes);
  assert.ok(bolt.delivery.type === 'projectile' && bolt.delivery.count === 3);
  world.player.skills[0] = bolt;
  return world;
}

for (const echo of [false, true]) {
  void test('Forked Bolt hits each enemy once per volley and piercing still works, echo ' + String(echo), (): void => {
    const world = forked(echo);
    const first = dummy(world, offset(1.4, 0));
    const second = dummy(world, offset(4, 0));
    const events = run(world, 1.3, [{ type: 'skill', slot: 0, aim: second.pos, targetId: second.id }]);
    for (const target of [first, second]) assert.equal(damageTo(events, target.id).length, echo ? 2 : 1);
  });
}

void test('unrestricted projectiles retain independent hit tracking', (): void => {
  const world = forked(false);
  const bolt = world.player.skills[0];
  assert.ok(bolt?.delivery.type === 'projectile');
  world.player.skills[0] = { ...bolt, delivery: { ...bolt.delivery, oncePerVolley: false } };
  const target = dummy(world, offset(1.4, 0));
  const events = run(world, 0.7, [{ type: 'skill', slot: 0, aim: target.pos, targetId: target.id }]);
  assert.equal(damageTo(events, target.id).length, 3);
});

void test('the ranged basic forms hit at least as hard as the opening swing and a double bolt beats one bolt', (): void => {
  const swing = shapeSkill('cleave').damage.weaponPercent;
  for (const form of ['spell_strike', 'quarrel']) {
    const basic = resolveSkill(shapeArena(['cleave']).content, shapeSkill('cleave'), [], [], [{ skill: 'cleave', becomes: form }]);
    assert.equal(basic.form, form);
    assert.ok(basic.damage.weaponPercent >= swing);
    assert.equal(basic.manaCost, 0);
  }
  const single = shapeSkill('storm_bolt').damage.weaponPercent;
  const echo = shapeSkill('storm_bolt_echo').damage.weaponPercent;
  assert.ok(echo < single && single < 2 * echo);
});

void test('Fanned Quarrel sends all five bolts forward inside a seventy degree cone', (): void => {
  const fan = shapeSkill('quarrel_fan');
  const single = shapeSkill('quarrel');
  assert.ok(fan.damage.weaponPercent < single.damage.weaponPercent);
  assert.ok(fan.damage.weaponPercent >= single.damage.weaponPercent * 0.9);
  const world = shapeArena(['quarrel_fan']);
  const events = run(world, 0.3, [{ type: 'skill', slot: 0, aim: offset(8, 0), targetId: null }]);
  const angles = events.flatMap((event): number[] => {
    if (event.type !== 'projectile_spawn') return [];
    const { x, z } = event.projectile.direction;
    return [Math.round(Math.atan2(z, x) * 360 / Math.PI) / 2];
  });
  assert.deepEqual(angles.toSorted((a: number, b: number): number => a - b), [-35, -17.5, 0, 17.5, 35]);
});
