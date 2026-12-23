import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { arrivedSkills, TOUCH_ARRIVAL } from './touch-arrival.ts';

void test('a skill that joins the bar is new, and the ones already there are not', (): void => {
  assert.deepEqual([...arrivedSkills(['cleave', null, null], ['cleave', 'storm_bolt', null])], ['storm_bolt']);
  assert.deepEqual([...arrivedSkills(['cleave', 'storm_bolt'], ['storm_bolt', 'cleave'])], []);
});

void test('the first look at a bar and another character bring nothing new', (): void => {
  assert.deepEqual([...arrivedSkills([], ['cleave', 'dodge_roll'])], []);
  assert.deepEqual([...arrivedSkills(['cleave', 'dodge_roll'], ['ghost_wave', 'dodge_roll', 'storm_bolt'])], []);
});

void test('the phone lights a new skill button after the skill tree has faded', (): void => {
  const css: string = readFileSync(new URL('./touch-arrival.css', import.meta.url), 'utf8');
  assert.ok(css.includes(`.tc-btn.${TOUCH_ARRIVAL.className} {`));
  assert.match(css, /animation: tc-learned [^;]+ var\(--spring-smooth-ms\);/);
  assert.ok(css.includes('.tc-btn.arriving.learned:not([data-hud-part]) {'));
});
