import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { emptyEquipment } from '../../sim/items.ts';
import { createRng } from '../../sim/rng.ts';
import { monsterScale } from '../../sim/world/monster-scale.ts';
import { must } from '../../test/support.ts';
import { playFight } from './evolve.ts';
import { founder } from './search-build.ts';
import type { Candidate } from './search-build.ts';
import { fight, progressRate } from './search-fight.ts';
import type { Fight } from './search-fight.ts';
import { readFightMessage } from './search-job.ts';
import type { FightJob, FightMessage } from './search-job.ts';

const content: Content = loadContent();
const SCENE = { weapon: 'stormcaller_stave', level: 20, seed: 7, turnRate: 4 } as const;

void test('a rotation waits for the aimed bolt to start before requesting the next slot', (): void => {
  const { level, seed, weapon } = SCENE;
  const slow: Content = { ...content, player: { ...content.player, strikeTurnRate: SCENE.turnRate } };
  const candidate: Candidate = {
    build: { name: 'Pivot', hero: null, weapon, skills: ['storm_bolt', 'squall'], route: ['storm_storm_bolt', 'stormcallers_focus', 'storm_1', 'forked_bolt', 'echo_squall'] },
    gear: { ...emptyEquipment(), weapon: { uid: 1, base: weapon, level, rarity: 'common', affixes: [], ledger: null } },
  };
  assert.deepEqual(fight(slow, level, candidate, seed, false, 'rotation').casts.slice(0, 2), ['Storm Bolt', 'Squall']);
});

void test('extended encounter jobs reproduce the same ranged pack and phased boss fights after transport', (): void => {
  const { level, seed, weapon } = SCENE;
  const candidate: Candidate = founder(content, createRng(seed), level, weapon);
  const job: FightJob = { level, seed, candidate, pack: false, policy: 'rotation', encounter: 'boss' };
  const boss: Fight = playFight(content, readFightMessage({ index: 0, job }).job);
  assert.equal(boss.monster, 'first_to_stop');
  assert.deepEqual(boss, fight(content, level, candidate, seed, false, 'rotation', 'boss'));
  assert.ok(boss.seconds <= 60);
  assert.ok(boss.incoming > 0 && boss.enemyCasts > 0);
  assert.ok(boss.damage > 0);
  assert.equal(boss.rate, boss.damage / boss.targetLife / (boss.clear ? boss.seconds : 60));
  assert.equal(progressRate(0.25, false, 2, 20), 0.25 / 20);
  const ranged: Fight = playFight(content, readFightMessage({ index: 1, job: { ...job, pack: true, encounter: 'ranged' } }).job);
  const drake = must(content.monsters.get('storm_drake'), 'drake');
  assert.equal(ranged.monster, drake.id);
  assert.equal(drake.behaviour.type, 'ranged');
  assert.equal(ranged.targetLife, 6 * Math.round(drake.life * monsterScale(content.world.scaling, level).life));
  assert.ok(ranged.damage > 0);
  assert.throws((): FightMessage => readFightMessage({ index: 2, job: { ...job, encounter: 'other' } }), /job\.encounter/);
});
