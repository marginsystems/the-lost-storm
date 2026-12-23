import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorldEvent } from '../../sim/world/types.ts';
import { createSkillArrival } from './skill-arrival.ts';
import type { SkillArrival } from './skill-arrival.ts';

const HERO: number = 7;
const learned = (skill: string, slot: number | null): WorldEvent => ({ type: 'skill_unlocked', hero: HERO, skill, slot });
const LEVEL: WorldEvent = { type: 'level_up', hero: HERO, level: 3 };

void test('with the skill tree closed every event passes at once and nothing waits', (): void => {
  const arrival: SkillArrival = createSkillArrival();
  const events: readonly WorldEvent[] = [learned('storm_bolt', 1), LEVEL];
  assert.deepEqual(arrival.pass(events, false), events);
  assert.deepEqual(arrival.release({ learned: ['storm_bolt'], bar: [null, 'storm_bolt'] }, false), []);
});

void test('a skill learned behind the open tree is announced once the tree has closed', (): void => {
  const arrival: SkillArrival = createSkillArrival();
  const player = { learned: ['cleave', 'storm_bolt'], bar: ['cleave', 'storm_bolt'] };
  assert.deepEqual(arrival.pass([learned('storm_bolt', 1), LEVEL], true), [LEVEL]);
  assert.deepEqual(arrival.release(player, true), []);
  assert.deepEqual(arrival.release(player, false), [learned('storm_bolt', 1)]);
  assert.deepEqual(arrival.release(player, false), []);
});

void test('a skill given back before the tree closed is never announced, and one taken twice is announced once', (): void => {
  const arrival: SkillArrival = createSkillArrival();
  arrival.pass([learned('storm_bolt', 1)], true);
  arrival.pass([learned('ghost_wave', 1)], true);
  arrival.pass([learned('ghost_wave', 1)], true);
  assert.deepEqual(arrival.release({ learned: ['ghost_wave'], bar: ['ghost_wave', null] }, false), [learned('ghost_wave', 0)]);
});

void test('a skill that found no room says so', (): void => {
  const arrival: SkillArrival = createSkillArrival();
  arrival.pass([learned('ghost_wave', null)], true);
  assert.deepEqual(arrival.release({ learned: ['ghost_wave'], bar: ['cleave'] }, false), [learned('ghost_wave', null)]);
});
