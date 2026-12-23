import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arrivedSkills } from './touch-arrival.ts';

void test('a skill that joins the bar is new, and the ones already there are not', (): void => {
  assert.deepEqual([...arrivedSkills(['cleave', null, null], ['cleave', 'storm_bolt', null])], ['storm_bolt']);
  assert.deepEqual([...arrivedSkills(['cleave', 'storm_bolt'], ['storm_bolt', 'cleave'])], []);
});

void test('the first look at a bar and another character bring nothing new', (): void => {
  assert.deepEqual([...arrivedSkills([], ['cleave', 'dodge_roll'])], []);
  assert.deepEqual([...arrivedSkills(['cleave', 'dodge_roll'], ['ghost_wave', 'dodge_roll', 'storm_bolt'])], []);
});
