import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import { coreFamilyPieces, familyComplete, familyPieces } from './content/power-rules.ts';
import type { Content, FamilyDef, ItemBaseDef, ItemSlot } from './content/types.ts';
import { ITEM_SLOTS } from './content/types.ts';
import { generateItem, rarityOf, slotOf } from './items.ts';
import { familyReading, wornPowers, wouldPassLimit } from './powers.ts';
import type { FamilyReading } from './powers.ts';
import { createRng } from './rng.ts';
import type { ItemInstance, World } from './world/types.ts';

const content: Content = loadContent();

function item(base: string, uid: number): ItemInstance {
  return must(generateItem(content, createRng(uid), uid, 60, base, null), base);
}

function bare(): World {
  const world: World = worldIn(content, 'hall_of_time', 1);
  for (const slot of ITEM_SLOTS) world.player.equipped[slot] = null;
  return world;
}

function choose(pieces: readonly ItemBaseDef[], size: number): ItemBaseDef[][] {
  if (size === 0) return [[]];
  return pieces.flatMap((piece: ItemBaseDef, at: number): ItemBaseDef[][] => choose(pieces.slice(at + 1), size - 1).map((rest: ItemBaseDef[]): ItemBaseDef[] => [piece].concat(rest)));
}

function slots(pieces: readonly ItemBaseDef[]): Set<ItemSlot | null> {
  return new Set<ItemSlot | null>(pieces.map((piece: ItemBaseDef): ItemSlot | null => piece.slot));
}

function fullSets(family: FamilyDef): ItemBaseDef[][] {
  return choose(familyPieces(content, family.id), familyComplete(content, family)).filter((set: ItemBaseDef[]): boolean => slots(set).size === set.length);
}

function wornTogether(a: FamilyDef, b: FamilyDef): ItemBaseDef[] | null {
  for (const first of fullSets(a)) {
    const taken: Set<ItemSlot | null> = slots(first);
    const second: ItemBaseDef[] | undefined = fullSets(b).find((set: ItemBaseDef[]): boolean => set.every((piece: ItemBaseDef): boolean => !taken.has(piece.slot)));
    if (second !== undefined) return [...first, ...second];
  }
  return null;
}

const SETS: readonly FamilyDef[] = [...content.families.values()].filter((family: FamilyDef): boolean => familyComplete(content, family) >= 3);

void test('the four build families each make a full set from any three of their four pieces', (): void => {
  assert.deepEqual(SETS.map((family: FamilyDef): string => family.id).toSorted(), ['forkweather', 'groundbreaker', 'millwheel', 'quietshot']);
  for (const family of SETS) {
    assert.equal(familyPieces(content, family.id).length, 4, family.id);
    assert.equal(familyComplete(content, family), 3, family.id);
  }
});

void test('every pair of three-piece families can be worn together in full, each piece in its own slot, with every power live', (): void => {
  const limit: number = must(rarityOf(content, item('the_millwheel', 1)).wornLimit, 'worn limit');
  for (const [at, a] of SETS.entries()) {
    for (const b of SETS.slice(at + 1)) {
      const outfit: ItemBaseDef[] | null = wornTogether(a, b);
      assert.ok(outfit !== null, `${a.id} and ${b.id} share a slot in every full set`);
      assert.ok(outfit.length <= limit, `${a.id} and ${b.id} need ${outfit.length} Legendaries`);
      const world: World = bare();
      for (const base of outfit) {
        const made: ItemInstance = item(base.id, world.nextItemUid);
        world.nextItemUid += 1;
        assert.equal(wouldPassLimit(content, world.player.equipped, made), false, base.id);
        const slot: ItemSlot = must(slotOf(content, made), base.id);
        assert.equal(world.player.equipped[slot], null, `${base.id} would replace a worn piece`);
        world.player.equipped[slot] = made;
      }
      assert.equal(wornPowers(content, world.player.equipped).length, outfit.length, `${a.id} and ${b.id}`);
      for (const piece of Object.values(world.player.equipped)) {
        if (piece === null) continue;
        assert.equal(familyReading(content, piece, world.player.equipped)?.full, true, `${piece.base} with ${a.id} and ${b.id}`);
      }
    }
  }
});

void test('a family complete at three reads full at three of four pieces, and not at two', (): void => {
  const world: World = bare();
  const crown: ItemInstance = item('crown_of_the_struck_hour', 10);
  world.player.equipped.head = crown;
  world.player.equipped.feet = item('forkstep_boots', 11);
  const two: FamilyReading = must(familyReading(content, crown, world.player.equipped), 'two');
  assert.deepEqual([two.count, two.complete, two.full], [2, 3, false]);
  world.player.equipped.charm = item('lantern_of_second_sounds', 12);
  const three: FamilyReading = must(familyReading(content, crown, world.player.equipped), 'three');
  assert.deepEqual([three.count, three.complete, three.full, three.pieces.length], [3, 3, true, 4]);
});

void test('a family with no count of its own is complete only with every piece', (): void => {
  const def: FamilyDef = must(content.families.get('fencewright'), 'fencewright');
  assert.equal(def.complete, null);
  assert.equal(familyComplete(content, def), familyPieces(content, 'fencewright').length);
});

void test('a duel still dresses each build in its family\'s first three pieces', (): void => {
  assert.deepEqual(coreFamilyPieces(content, 'forkweather').map((base: ItemBaseDef): string => base.id), ['wirethread_gloves', 'lantern_of_second_sounds', 'crown_of_the_struck_hour']);
  assert.deepEqual(coreFamilyPieces(content, 'quietshot').map((base: ItemBaseDef): string => base.id), ['quietshot', 'nightjar_gloves', 'longsight_coat']);
});
