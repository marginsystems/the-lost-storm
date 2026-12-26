import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, SkillDef } from '../../sim/content/types.ts';
import { heldForm, refreshPlayer } from '../../sim/world/character.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { World } from '../../sim/world/types.ts';
import { must } from '../../test/support.ts';
import { pickedSkill, pickerCentre, pickerLook } from './picker-preview.ts';
import { tooltipSpot } from './tooltip.ts';

const content: Content = loadContent();

void test('Cleave in the hotbar previews the equipped Millwheel until another skill is inspected or the blade is removed', (): void => {
  const world: World = createWorld(content, { seed: 84, save: null });
  const { player } = world;
  const cleave: SkillDef = must(content.skills.get('cleave'), 'cleave');
  const other = { shown: must(content.skills.get('storm_bolt'), 'bolt'), state: 'locked' };
  player.equipped.weapon = { uid: 73, base: 'the_millwheel', rarity: 'stormtouched', level: 1, affixes: [], ledger: null };
  refreshPlayer(world);
  const look: string = pickerLook(player);
  const slot = { shown: heldForm(content, player, cleave), state: 'current' };
  const choices = [other, slot];
  const current: SkillDef = must(pickedSkill(choices, null), 'Millwheel');
  assert.equal(current.id, 'cleave');
  assert.equal(current.form, 'cleave_millwheel');
  assert.equal(current.press?.type, 'channel');
  assert.equal(pickedSkill(choices, other), other.shown);
  assert.equal(pickedSkill(choices, null), current);
  player.equipped.weapon = null;
  refreshPlayer(world);
  slot.shown = heldForm(content, player, cleave);
  assert.notEqual(pickerLook(player), look);
  assert.equal(pickedSkill(choices, null)?.form, 'cleave');
});

void test('empty slots preview the first available choice and never assign a locked skill', (): void => {
  const locked = { shown: must(content.skills.get('ghost_wave'), 'wave'), state: 'locked' };
  const known = { shown: must(content.skills.get('cleave'), 'cleave'), state: 'elsewhere' };
  assert.equal(pickedSkill([locked, known], null), known.shown);
  assert.equal(pickedSkill([locked], null), null);
  assert.equal(pickedSkill([], null), null);
});

void test('the scaled picker fits left and right slots with room for the skill tooltip beside the animation', (): void => {
  for (const [width, view] of [[236, 1440], [426, 780], [185, 590]] as const) {
    for (const at of [12, view / 2, view - 12]) {
      const centre: number = pickerCentre(at, width, view);
      const left: number = centre - width / 2;
      const right: number = centre + width / 2;
      assert.ok(left >= 0 && right <= view);
      const tip = tooltipSpot(at, 390, 280, 380, { top: 0, left: 0, right: view, bottom: 652 }, { top: 50, left, right, bottom: 509 });
      assert.ok(tip.left + 280 <= left || tip.left >= right);
    }
  }
});
