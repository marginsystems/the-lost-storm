import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { startingPlaces } from '../../sim/progression.ts';
import { chartRoute } from './chart-model.ts';
import { stepsFrom } from './chart-steps.ts';

const content: Content = loadContent();

void test('the steps to a place are the points a route to it takes', (): void => {
  const held: readonly string[] = ['storm_storm_bolt', 'stormcallers_focus'];
  const steps: ReadonlyMap<string, number> = stepsFrom(content, held);
  for (const id of ['storm_2', 'storm_blade_far', 'blade_wind_far', 'wind_8']) assert.equal(steps.get(id), chartRoute(content, held, id).length);
  assert.equal(steps.get('storm_storm_bolt'), 0);
});

void test('with nothing held a starting place is one step away', (): void => {
  const steps: ReadonlyMap<string, number> = stepsFrom(content, []);
  for (const id of startingPlaces(content)) assert.equal(steps.get(id), 1);
});

void test('with nothing held the starting places stay one step away when another place is counted as held', (): void => {
  const steps: ReadonlyMap<string, number> = stepsFrom(content, [], ['storm_blade_far']);
  assert.equal(steps.get('storm_blade_far'), 0);
  for (const id of startingPlaces(content)) assert.equal(steps.get(id), 1);
  const [first]: readonly string[] = startingPlaces(content);
  assert.ok(first !== undefined);
  assert.equal(stepsFrom(content, [], [first]).get(first), 0);
});

void test('a place counted as held brings the places around it closer', (): void => {
  const held: readonly string[] = ['storm_storm_bolt'];
  const before: number = stepsFrom(content, held).get('stone_echo_far') ?? 0;
  assert.ok(before > 1);
  assert.equal(stepsFrom(content, held, ['stone_echo_far']).get('stone_echo_far'), 0);
});
