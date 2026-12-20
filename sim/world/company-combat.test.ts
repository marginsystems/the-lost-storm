import { cellIndex, lineOfSight } from '../nav/grid.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { made } from '../../test/save-support.ts';
import { dummy, offset, run, shapeArena } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import { distance } from '../math.ts';
import { orderFor, seeShade } from '../rl/shade-mind.ts';
import { SHADE_FOE, SHADE_SELF } from '../rl/shade-contract.ts';
import { offenceOf } from './combat.ts';
import { huntPilot } from './minion-pilot.ts';
import { callMinions } from './minions.ts';
import type { World } from './types.ts';

function solo(weapon: string): World {
  const world = shapeArena(['echo_company']);
  const skill = must(world.player.skills[0], 'company');
  if (skill.delivery.type !== 'summon') throw new Error('expected summon');
  must(world.player.company[0], 'Ash').gear.weapon = made(weapon, 'common', 32);
  callMinions(world, offenceOf(world.player), skill, { ...skill.delivery, count: 1, spread: 0 }, world.player.pos);
  must(world.minions[0], 'fighter').facing = Math.PI / 2;
  return world;
}

void test('melee weapons have different swings, timing, reach and impact', (): void => {
  const swings = ['rusted_blade', 'woodsman_hatchet', 'flanged_mace', 'tempest_greatsword'].map((weapon: string) => must(solo(weapon).minions[0], weapon));
  assert.deepEqual(swings.map((fighter): string => fighter.attack.animation), ['attack', 'attack_b', 'slam', 'sweep']);
  assert.equal(new Set(swings.map((fighter): number => fighter.attack.cooldown)).size, 4);
  const [blade, axe, mace, great] = swings;
  assert.ok(blade && axe && mace && great);
  assert.ok(blade.attack.cooldown < great.attack.cooldown && great.attack.engageRange > axe.attack.engageRange);
  assert.ok(mace.attack.stagger > blade.attack.stagger);
  assert.ok(great.attack.delivery.type === 'arc' && blade.attack.delivery.type === 'arc' && great.attack.delivery.arcDegrees > blade.attack.delivery.arcDegrees);
});

void test('ranged attacks launch from the Echo and retain kill credit after swapping gear', (): void => {
  for (const weapon of ['worn_crossbow', 'hexwood_staff']) {
    const world = solo(weapon);
    const fighter = must(world.minions[0], 'fighter');
    fighter.pos = offset(0, 2);
    const ash = must(world.player.company[0], 'Ash');
    const foe = dummy(world, offset(7, 2));
    foe.life = 1;
    foe.maxLife = 1;
    run(world, fighter.def.rise + fighter.attack.windup + 0.08);
    const shot = must(world.projectiles[0], 'in flight');
    assert.deepEqual(shot.from, fighter.pos);
    assert.equal(shot.companionId, ash.id);
    assert.equal(shot.skill.animation, weapon === 'worn_crossbow' ? 'shoot' : 'cast');
    assert.equal(world.player.company[0]?.damage, 0);
    ash.gear.weapon = null;
    run(world, 0.5);
    assert.equal(fighter.attack.delivery.type, 'arc');
    assert.equal(fighter.attack.animation, 'attack_b');
    assert.equal(ash.kills, 1);
    assert.ok(ash.damage > 0 && ash.xp > 0);
  }
});

void test('the model and fallback see a ranged target and retreat while reloading', (): void => {
  const world = solo('hand_crossbow');
  const fighter = must(world.minions[0], 'fighter');
  const foe = dummy(world, offset(7, 0));
  const intent = { type: 'engage', targetId: foe.id } as const;
  const index = SHADE_SELF.length + SHADE_FOE.indexOf('inReach');
  assert.equal(seeShade(world, fighter).obs[index], 1);
  assert.equal(orderFor(world, fighter, intent).type, 'strike');
  foe.pos = offset(2, 0);
  fighter.cooldown = 0.3;
  const move = huntPilot(world, fighter);
  assert.deepEqual(orderFor(world, fighter, intent), move);
  assert.ok(move.type === 'move' && distance(move.to, foe.pos) > distance(fighter.pos, foe.pos));
  must(world.player.company[0], 'Ash').gear.weapon = null;
  run(world, 0.1);
  foe.pos = offset(7, 0);
  assert.equal(seeShade(world, fighter).obs[index], 0);
  assert.equal(orderFor(world, fighter, intent).type, 'move');
});

void test('a bolt needs a clear line and a weapon swap cancels an unfinished shot', (): void => {
  const world = solo('worn_crossbow');
  const fighter = must(world.minions[0], 'fighter');
  const foe = dummy(world, offset(6, 0));
  const point = offset(4, 0);
  const cell = cellIndex(world.grid, point.x, point.z);
  world.grid.solid[cell] = 1;
  assert.equal(lineOfSight(world.grid, fighter.pos, foe.pos), false);
  assert.equal(seeShade(world, fighter).obs[SHADE_SELF.length + SHADE_FOE.indexOf('inReach')], 0);
  const move = huntPilot(world, fighter);
  assert.ok(move.type === 'move' && move.direct === true);
  assert.ok(lineOfSight(world.grid, move.to, foe.pos));
  const solids = world.grid.solid.slice();
  world.grid.solid.fill(1);
  assert.equal(huntPilot(world, fighter).type, 'hold');
  world.grid.solid.set(solids);
  world.grid.solid[cell] = 0;
  run(world, fighter.def.rise + 0.05);
  assert.ok(fighter.strikeLeft > 0);
  must(world.player.company[0], 'Ash').gear.weapon = made('tempest_greatsword', 'common', 48);
  const events = run(world, 0.3);
  assert.equal(events.some((event): boolean => event.type === 'projectile_spawn'), false);
  assert.equal(fighter.attack.animation, 'sweep');
  assert.ok(fighter.cooldown > 0);
});

void test('an Echo turns back toward the target before releasing a bolt', (): void => {
  const world = solo('hand_crossbow');
  const fighter = must(world.minions[0], 'fighter');
  fighter.facing = -Math.PI / 2;
  dummy(world, offset(7, 0));
  const early = run(world, fighter.def.rise + 0.1);
  assert.ok(!early.some((event): boolean => event.type === 'minion_strike'));
  const later = run(world, 0.32);
  assert.ok(later.some((event): boolean => event.type === 'projectile_spawn'));
  assert.ok(Math.sin(fighter.facing) > 0.99);
});
