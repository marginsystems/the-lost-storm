import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, SkillTreeNodeDef } from '../../sim/content/types.ts';
import { findNode } from '../../sim/progression.ts';
import { createWorld } from '../../sim/world/create.ts';
import { readyBenchHero } from '../../sim/world/bench-hero.ts';
import { heldForm, refreshPlayer } from '../../sim/world/character.ts';
import type { World } from '../../sim/world/types.ts';
import { must } from '../../test/support.ts';
import { skillMeasures, studyPoint, type SkillStudy } from './skill-study.ts';
import { studyChoices } from './skill-theatre.ts';
import { beginnings } from './tree-beginning.ts';

const content: Content = loadContent();
const node = (id: string): SkillTreeNodeDef => must(findNode(content, id), id);

function fresh(): World {
  const world: World = createWorld(content, { seed: 4, save: null });
  world.player.level = 18;
  world.player.bar = ['storm_bolt', 'thunderclap', 'cleave'];
  refreshPlayer(world);
  return world;
}

void test('previews compute the same numbers as a purchased reach, cost or cooldown point without spending it', (): void => {
  for (const id of ['rolling_thunder', 'storm_6', 'static_front_thin_air']) {
    const world: World = fresh();
    const original: string = JSON.stringify(world.player);
    const study: SkillStudy = studyPoint(world, node(id));
    const after = must(study.after, id);
    assert.equal(JSON.stringify(world.player), original);
    assert.ok(study.before !== null && study.values.length > 0);
    assert.deepEqual(study.before.skill, heldForm(content, world.player, must(content.skills.get(after.skill.id), id)));
    world.player.allocated.push(id);
    refreshPlayer(world);
    assert.deepEqual(after.skill, heldForm(content, world.player, must(content.skills.get(after.skill.id), id)));
    assert.deepEqual(studyPoint(world, node(id)), study);
  }
});

void test('an upper branch compares the actual precursor to the sustained spin', (): void => {
  const world: World = fresh();
  world.player.allocated = ['whirling_cleave'];
  const study: SkillStudy = studyPoint(world, node('endless_turn'));
  assert.equal(study.before?.skill.form, 'cleave_whirl');
  assert.equal(study.after?.skill.form, 'cleave_millwheel');
  assert.deepEqual(world.player.allocated, ['whirling_cleave']);
  world.player.allocated.push('endless_turn');
  assert.ok(studyPoint(world, node('millstone')).values.some((row): boolean => row.label === 'Momentum cap'));
});

void test('flat bonuses show the two real stat values without attaching an unrelated attack', (): void => {
  const world: World = fresh();
  const study: SkillStudy = studyPoint(world, node('stormcallers_focus'));
  assert.equal(study.after, null);
  assert.ok(study.values.some((row): boolean => Number(row.after) - Number(row.before) === 25));
});

void test('opening the large preview retains each starting choice and offers both sides of a dual unlock', (): void => {
  const starts = beginnings(content, null).map((entry): SkillTreeNodeDef => entry.node);
  for (const start of starts) {
    const { index, choices } = studyChoices(start, start.unlock, starts);
    assert.equal(choices[index]?.node.id, start.id);
  }
  const dual: SkillTreeNodeDef = node('stone_flashover');
  const { choices } = studyChoices(dual, 'flashover', []);
  assert.deepEqual(choices.map((choice): string | null => choice.form), ['flashover', 'ember_swift']);
  const world: World = fresh();
  const landing = must(studyPoint(world, dual, 'ember_swift').after, 'flight');
  assert.match(skillMeasures(world, landing), /Landing radius 1\.6 m/);
});

void test('overridden changes are marked as form examples and a rival form uses its own node', (): void => {
  const world: World = fresh();
  const whirl: SkillTreeNodeDef = node('whirling_cleave');
  const alternate = must(studyPoint(world, whirl, 'cleave_heave').after, 'heaving cleave');
  assert.equal(alternate.skill.form, 'cleave_heave');
  assert.ok(alternate.allocated.includes('heaving_cleave'));
  assert.deepEqual(readyBenchHero(world, { level: 18, bar: ['cleave'], weapon: 'the_millwheel', seed: 24 }), []);
  assert.equal(studyPoint(world, whirl).example, true);
  assert.equal(world.player.skills[0]?.form, 'cleave_millwheel');
});
