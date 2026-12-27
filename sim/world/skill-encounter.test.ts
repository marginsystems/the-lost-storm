import assert from 'node:assert/strict';
import { test } from 'node:test';
import { plainHero } from '../appearance.ts';
import { loadContent } from '../content/content.ts';
import type { Content, SkillDef, SkillVariant, StatBlock } from '../content/types.ts';
import { distance } from '../math.ts';
import { readyBenchHero } from './bench-hero.ts';
import { createWorld } from './create.ts';
import type { World, WorldEvent } from './types.ts';
import { must } from '../../test/support.ts';
import { createSkillEncounter, type SkillEncounter } from './skill-encounter.ts';
import { REHEARSAL } from './skill-rehearsal.ts';

const content: Content = loadContent();
const active: World = createWorld(content, { seed: 71, save: null });

function example(id: string, targets: 'single' | 'group' = 'single'): SkillEncounter {
  const skill: SkillDef = must(content.skills.get(id), id);
  return createSkillEncounter(content, active.player, skill, { targets });
}

function play(encounter: SkillEncounter, until: number = encounter.plan.cycle): WorldEvent[] {
  const events: WorldEvent[] = [];
  while (encounter.elapsed < until) {
    encounter.step(REHEARSAL.step);
    events.push(...encounter.world.events);
  }
  return events;
}

void test('Millwheel earns momentum through actual hits, releases and leaves live resources and randomness unchanged', (): void => {
  const state: string = JSON.stringify([active.player, active.monsters, active.events]);
  const encounter = example('cleave_millwheel', 'group');
  const { world } = encounter;
  const events: WorldEvent[] = play(encounter, 1);
  assert.ok(world.player.momentum.value > 0);
  assert.equal(world.player.action?.phase, 'channel');
  const victims = new Set(events.flatMap((event: WorldEvent): number[] => event.type === 'damage' ? [event.targetId] : []));
  assert.equal(victims.size, 3);
  assert.ok(events.filter((event: WorldEvent): boolean => event.type === 'skill_impact').length > 1);
  play(encounter);
  assert.equal(world.player.action, null);
  assert.equal(JSON.stringify([active.player, active.monsters, active.events]), state);
  assert.notEqual(world.rng, active.rng);
  assert.notEqual(world.player.equipped, active.player.equipped);
});

void test('a hit respects facing, range and the actual moment of release, then uses the normal knockback solver', (): void => {
  const encounter = example('thunderhead', 'group');
  const [near, far, behind] = encounter.world.monsters;
  assert.ok(near && far && behind);
  const from = { ...near.pos };
  far.pos.x += 10;
  behind.pos.x -= 6;
  play(encounter, encounter.plan.windup - REHEARSAL.step * 2);
  assert.equal(near.life, near.maxLife);
  const hits = play(encounter).filter((event: WorldEvent): boolean => event.type === 'damage');
  assert.equal(hits.length, 1);
  assert.ok(near.life < near.maxLife);
  assert.ok(distance(from, near.pos) > 0);
  assert.equal(far.life, far.maxLife);
  assert.equal(behind.life, behind.maxLife);
});

void test('projectiles travel before hitting and an area spell pulses more than once', (): void => {
  const flight = example('storm_bolt');
  const target = must(flight.world.monsters[0], 'single target');
  assert.equal(flight.world.monsters.length, 1);
  while (flight.elapsed < flight.plan.cycle && flight.world.projectiles.length === 0) flight.step(REHEARSAL.step);
  assert.ok(flight.world.projectiles.length > 0);
  assert.equal(target.life, target.maxLife);
  play(flight);
  assert.ok(target.life < target.maxLife);
  const area = example('squall');
  const events = play(area);
  assert.ok(events.filter((event: WorldEvent): boolean => event.type === 'area' && event.stage === 'pulse').length > 1);
  assert.ok(events.some((event: WorldEvent): boolean => event.type === 'damage'));
});

void test('dodge rolls cross their full distance without dealing invented damage', (): void => {
  const roll = example('dodge_roll');
  const events = play(roll);
  assert.ok(Math.abs(distance(roll.world.player.pos, roll.plan.origin) - roll.plan.span) < 0.01);
  assert.ok(!events.some((event: WorldEvent): boolean => event.type === 'damage'));
});

void test('simultaneous builds use independent passive stats, loadouts and clocks', (): void => {
  const skill: SkillDef = must(content.skills.get('cleave_millwheel'), 'cleave_millwheel');
  const single = example(skill.id);
  const stats: StatBlock = { ...active.player.stats, maxLife: active.player.stats.maxLife + 12, attackSpeed: active.player.stats.attackSpeed + 0.4 };
  const compare = createSkillEncounter(content, active.player, skill, { targets: 'group', stats, allocated: [] });
  assert.ok(compare.plan.windup < single.plan.windup);
  assert.equal(compare.world.player.maxLife, stats.maxLife);
  assert.notEqual(compare.world.player.stats, stats);
  compare.world.player.powers.empowers.push({ key: 'temporary', timeLeft: REHEARSAL.step, skillMods: [], look: null });
  play(compare, 1);
  assert.equal(compare.world.player.powers.empowers.length, 0);
  assert.equal(compare.world.player.skills[0], skill);
  assert.deepEqual(compare.world.player.stats, stats);
  assert.equal(compare.world.player.maxLife, stats.maxLife);
  assert.equal(single.elapsed, -REHEARSAL.start);
  assert.equal(single.world.player.momentum.value, 0);
  assert.equal(single.world.player.stats.maxLife, active.player.stats.maxLife);
});

void test('each damaging skill-tree form can connect with a single enemy', (): void => {
  const missed: string[] = [];
  for (const node of content.skillTree) {
    const forms: string[] = node.variants.map((change: SkillVariant): string => change.becomes);
    if (node.unlock !== null) forms.push(node.unlock);
    for (const id of forms) {
      const encounter: SkillEncounter = example(id);
      const { damage, trail, delivery } = encounter.plan.skill;
      if (damage.flatMax <= 0 && damage.weaponPercent <= 0 && trail === null && delivery.type !== 'summon') continue;
      const hits: boolean = play(encounter).some((event: WorldEvent): boolean => event.type === 'damage' && event.targetTeam === 'monster');
      if (!hits) missed.push(id);
    }
  }
  assert.deepEqual(missed, []);
});

void test('a travelling attack crosses the stage, lays a trail and lands before replay', (): void => {
  const encounter: SkillEncounter = example('ember_swift');
  const events: WorldEvent[] = play(encounter);
  assert.ok(distance(encounter.plan.origin, encounter.world.player.pos) > 3);
  assert.ok(events.some((event: WorldEvent): boolean => event.type === 'area' && event.stage === 'start'));
  assert.ok(events.some((event: WorldEvent): boolean => event.type === 'skill_impact' && event.skill.id === 'ember_swift_landing'));
  assert.equal(encounter.world.player.action, null);
});

void test('the equipped Millwheel transforms Cleave and makes repeated contact for either hero', (): void => {
  for (const hero of content.player.heroes) {
    if (!plainHero(hero.id)) continue;
    const game: World = createWorld(content, { seed: 24, hero: hero.id, save: null });
    assert.deepEqual(readyBenchHero(game, { level: 18, bar: ['cleave'], weapon: 'the_millwheel', seed: 24 }), []);
    const skill: SkillDef = must(game.player.skills[0], 'equipped Cleave');
    assert.equal(skill.form, 'cleave_millwheel');
    const encounter: SkillEncounter = createSkillEncounter(content, game.player, skill, { targets: 'group' });
    assert.equal(encounter.world.player.hero, hero.id);
    assert.equal(encounter.world.player.equipped.weapon?.base, 'the_millwheel');
    assert.equal(encounter.world.monsters[0]?.level, game.player.level);
    const hits: WorldEvent[] = play(encounter).filter((event: WorldEvent): boolean => event.type === 'damage');
    assert.ok(hits.length > 3, hero.id);
  }
});

void test('rolls, blinks and flights begin their return trip at the actual landing point', (): void => {
  for (const id of ['dodge_roll_riptide', 'dodge_roll_slip', 'ember_swift']) {
    const outbound: SkillEncounter = example(id);
    play(outbound);
    assert.ok(outbound.plan.traverses);
    const landing = { ...outbound.world.player.pos };
    const returning: SkillEncounter = createSkillEncounter(content, active.player, outbound.plan.skill, { targets: 'single' }, landing);
    assert.deepEqual(returning.world.player.pos, landing, id);
    assert.ok(returning.plan.aim.x < 0, id);
    play(returning);
    assert.ok(distance(returning.world.player.pos, outbound.plan.origin) < 0.5, id);
  }
});
