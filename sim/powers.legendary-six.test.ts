import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import type { Content, ItemSlot, SkillDef } from './content/types.ts';
import { generateItem, rarityOf, slotOf } from './items.ts';
import { familyReading, heldPowers, wornPowers, wouldPassLimit } from './powers.ts';
import { createRng } from './rng.ts';
import { resolveSkill } from './stats.ts';
import type { ItemInstance, World } from './world/types.ts';

const content: Content = loadContent();
const TWO_FAMILIES_AND_BOOTS: readonly string[] = ['wirethread_gloves', 'lantern_of_second_sounds', 'crown_of_the_struck_hour', 'hillfall', 'cairnheart_plate', 'mist_treader_boots'];

function item(base: string, uid: number): ItemInstance {
  return must(generateItem(content, createRng(uid), uid, 5, base, null), base);
}

function wear(world: World, base: string): ItemInstance {
  const made: ItemInstance = item(base, world.nextItemUid);
  world.nextItemUid += 1;
  const slot: ItemSlot = must(slotOf(content, made), base);
  assert.equal(wouldPassLimit(content, world.player.equipped, made), false, base);
  world.player.equipped[slot] = made;
  return made;
}

function dressed(): World {
  const world: World = worldIn(content, 'hall_of_time', 1);
  for (const base of TWO_FAMILIES_AND_BOOTS) wear(world, base);
  return world;
}

function resolved(world: World, id: string, powered: boolean): SkillDef {
  const powers = powered ? heldPowers(content, world.player.equipped, world.player.powers) : [];
  return resolveSkill(content, must(content.skills.get(id), id), [], powers, [], world.player.wielding, world.player.changes);
}

void test('the Legendary rarity lets six be worn at once', (): void => {
  assert.equal(rarityOf(content, item('the_millwheel', 1)).wornLimit, 6);
});

void test('six Legendaries from three families are all worn, a seventh is refused, and a worn one can still be swapped in its own slot', (): void => {
  const world: World = dressed();
  assert.equal(wornPowers(content, world.player.equipped).length, 6);
  assert.equal(wouldPassLimit(content, world.player.equipped, item('gyre_stitched_breeches', 90)), true);
  assert.equal(wouldPassLimit(content, world.player.equipped, item('grinders_bracers', 91)), false);
});

void test('a full set and a second family worn together each keep every piece counted', (): void => {
  const world: World = dressed();
  const crown: ItemInstance = must(world.player.equipped.head, 'crown');
  const plate: ItemInstance = must(world.player.equipped.chest, 'plate');
  assert.equal(familyReading(content, crown, world.player.equipped)?.count, 3);
  assert.equal(familyReading(content, plate, world.player.equipped)?.count, 2);
});

void test('the skill powers of two families and a lone piece all apply together', (): void => {
  const world: World = dressed();
  const fork: SkillDef = resolved(world, 'forkline', true);
  const bareFork: SkillDef = resolved(world, 'forkline', false);
  assert.ok(fork.delivery.type === 'chain' && bareFork.delivery.type === 'chain');
  assert.equal(fork.delivery.jumps, bareFork.delivery.jumps + 2);
  assert.ok(resolved(world, 'storm_bolt', true).damage.weaponPercent > resolved(world, 'storm_bolt', false).damage.weaponPercent);
  assert.ok(resolved(world, 'dodge_roll', true).cooldown < resolved(world, 'dodge_roll', false).cooldown);
});
