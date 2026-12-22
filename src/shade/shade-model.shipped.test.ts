import { teamHit, teamVictory } from '../../sim/rl/echo-team.ts';
import { learnTactics } from '../../sim/rl/echo-memory.ts';
import { must } from '../../test/support.ts';
import { distance } from '../../sim/math.ts';
import { armCompany } from '../../sim/world/company-combat.ts';
import { callMinions } from '../../sim/world/minions.ts';
import { applyHit, offenceOf } from '../../sim/world/combat.ts';
import { made, played, roundTrip } from '../../test/save-support.ts';
import { cast, dummy, offset, run, shapeArena } from '../../test/shape-support.ts';
import type { World } from '../../sim/world/types.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { echoFingerprint, echoNetFits, echoInput } from '../../sim/rl/echo-contract.ts';
import { sampleOption, trialReturns } from '../../sim/rl/echo-training.ts';
import { readShadeNet, shadeLogits } from '../../sim/rl/shade-net.ts';
import { createRng } from '../../sim/rng.ts';
import { shippedShadeBrain } from './shade-model.ts';

const SHIPPED = readFileSync('public/models/rl/echo-policy.bin');

const MODEL = SHIPPED.toString('base64');

void test('the bundled model fits the four Echo heads and refuses a stale contract', (): void => {
  const net = readShadeNet(SHIPPED);
  assert.equal(echoFingerprint(), 'cc48d1cc');
  assert.ok(echoNetFits(net));
  assert.ok(!echoNetFits({ ...net, fingerprint: 'obsolete' }));
  assert.notEqual(shippedShadeBrain(MODEL), null);
});

void test('each learned head predicts unseen weapon trials', (): void => {
  const net = readShadeNet(SHIPPED);
  const rng = createRng(11704);
  const errors = new Float64Array(4);
  for (let i = 0; i < 2048; i += 1) {
    const option = sampleOption(rng);
    const predictions = shadeLogits(net, echoInput(option));
    trialReturns(option, rng).forEach((value: number, head: number): void => {
      errors[head] = (errors[head] ?? 0) + Math.abs((predictions[head] ?? NaN) - value);
    });
  }
  for (const error of errors) assert.ok(error / 2048 < 0.18, String(error / 2048));
});

void test('each personality lands hits with every weapon in open combat', (): void => {
  for (const weapon of ['rusted_blade', 'woodsman_hatchet', 'flanged_mace', 'tempest_greatsword', 'worn_crossbow', 'hexwood_staff']) {
    const world = shapeArena(['echo_company']);
    world.minionBrain = shippedShadeBrain(MODEL);
    for (const [i, member] of world.player.company.entries()) member.gear.weapon = made(weapon, 'common', i + 1);
    const foe = dummy(world, offset(7, 0));
    cast(world, 0, foe.pos);
    run(world, 5);
    const damage = world.player.company.map((member): number => member.damage);
    assert.ok(damage.every((amount: number): boolean => amount > 0), weapon + ' ' + damage.join(', '));
  }
});

function squad(): World {
  const world = shapeArena(['echo_company']);
  for (const [i, member] of world.player.company.entries()) member.gear.weapon = made('hand_crossbow', 'common', i + 1);
  const skill = must(world.player.skills[0], 'company');
  assert.ok(skill.delivery.type === 'summon');
  callMinions(world, offenceOf(world.player), skill, skill.delivery, world.player.pos);
  for (const fighter of world.minions) {
    fighter.pos = offset(6, 0);
    fighter.cooldown = 0;
  }
  return world;
}

for (const lessons of [0, 1000]) {
  void test(`identical crossbows yield distinct target preferences after ${lessons} lessons`, (): void => {
    const world = squad();
    for (const member of world.player.company) {
      for (let i = 0; i < lessons; i += 1) {
        member.memory = learnTactics(member.memory, 'crossbow', { focus: 1, guard: -1, near: 1, reach: 1, flank: -1 }, 1);
      }
    }
    const nearHero = dummy(world, offset(0.5, 0));
    const wounded = dummy(world, offset(6, -6));
    wounded.life = 1;
    const caster = dummy(world, offset(6, 6));
    caster.action = { skill: must(world.content.skills.get('test_slam'), 'slam'), phase: 'windup', timeLeft: 0.5, windup: 1, recovery: 1, direction: { x: 0, z: -1 }, target: null, travelSpeed: 0, travelLeft: 0, slot: null, elapsed: 0.5, goal: null, turned: 0, steeredAt: 0 };
    const flank = dummy(world, offset(1.5, 0));
    const brain = shippedShadeBrain(MODEL);
    const choices = world.minions.map((fighter): number | null => {
      const order = brain(world, fighter);
      return order?.type === 'strike' ? order.targetId : null;
    });
    assert.deepEqual(choices.slice(0, 3), [nearHero.id, wounded.id, caster.id]);
    must(world.minions[0], 'Ash').targetId = nearHero.id;
    const rook = shippedShadeBrain(MODEL)(world, must(world.minions[3], 'Rook'));
    assert.deepEqual(rook, { type: 'strike', targetId: flank.id });
  });
}

void test('Pip remembers the player’s focus across reloads and still prioritizes finishing', (): void => {
  const training = squad();
  training.minionBrain = shippedShadeBrain(MODEL);
  const enemy = dummy(training, offset(6, 5));
  run(training, 2);
  enemy.life = 1;
  applyHit(training, offenceOf(training.player), enemy, must(training.content.skills.get('cleave'), 'cleave'), { x: 0, z: 1 });
  const saved = played();
  saved.player.company = training.player.company;
  const memory = must(roundTrip(saved).company[1]?.memory, 'Pip’s memory');
  const battle = squad();
  const pip = must(battle.minions[1], 'Pip');
  const first = dummy(battle, offset(6, -5));
  const second = dummy(battle, offset(6, 5));
  battle.player.intent = { type: 'attack', slot: 0, targetId: second.id };
  const decide = (): number | null => {
    const order = shippedShadeBrain(MODEL)(battle, pip);
    return order?.type === 'strike' ? order.targetId : null;
  };
  assert.equal(decide(), first.id);
  must(battle.player.company[1], 'Pip').memory = memory;
  assert.equal(decide(), second.id);
  const member = must(battle.player.company[1], 'Pip');
  const trained = { ...memory, shared: { ...memory.shared, focus: 0.5 }, weapons: { crossbow: { ...memory.shared, focus: 0.5 } } };
  const follows = (lessons: number): number => {
    member.memory = { ...trained, lessons };
    let count = 0;
    for (let percent = 1; percent <= 20; percent += 1) {
      first.life = first.maxLife * percent / 20;
      if (decide() === second.id) count += 1;
    }
    return count;
  };
  assert.ok(follows(1000) > follows(1));
  member.memory = { ...trained, lessons: 1000 };
  first.life = 1;
  assert.equal(decide(), first.id);
});

void test('a learned retreat changes to a direct advance on a live weapon swap', (): void => {
  const world = squad();
  const fighter = must(world.minions[0], 'Ash');
  world.minions = [fighter];
  const foe = dummy(world, offset(9, 0));
  const brain = shippedShadeBrain(MODEL);
  fighter.cooldown = 0.6;
  const away = brain(world, fighter);
  assert.ok(away?.type === 'move' && away.direct === true && distance(away.to, foe.pos) > 3);
  must(world.player.company[0], 'Ash').gear.weapon = made('rusted_blade', 'common', 1);
  armCompany(world, fighter, world.player);
  const toward = brain(world, fighter);
  assert.ok(toward?.type === 'move' && toward.direct === true && distance(toward.to, foe.pos) < 3);
});

void test('Pip learns when to join Ash or split after reload without giving up finishing', (): void => {
  for (const together of [true, false]) {
    const training = squad();
    const hero = training.player;
    const ash = must(hero.company[0], 'Ash');
    const pip = must(hero.company[1], 'Pip');
    for (let i = 0; i < 20; i++) {
      const target = dummy(training, offset(6, -5));
      const other = together ? target : dummy(training, offset(6, 5));
      teamHit(training, hero, target, ash, offset(6, 0), 4500);
      teamHit(training, hero, other, pip, offset(6, 0), 4500);
      teamVictory(target, hero, ash);
      teamVictory(other, hero, pip);
      training.time += 5;
    }
    const save = played();
    save.player.company = hero.company;
    const world = squad();
    world.player.company = [...roundTrip(save).company];
    const free = dummy(world, offset(6, -5));
    const claimed = dummy(world, offset(6, 5));
    const partner = must(world.minions[0], 'Ash');
    partner.age = 1;
    partner.targetId = claimed.id;
    const fighter = must(world.minions[1], 'Pip');
    const brain = shippedShadeBrain(MODEL);
    assert.deepEqual(brain(world, fighter), { type: 'strike', targetId: together ? claimed.id : free.id });
    const weak = together ? free : claimed;
    weak.life = 1;
    world.time += 1;
    assert.deepEqual(brain(world, fighter), { type: 'strike', targetId: weak.id });
  }
});
