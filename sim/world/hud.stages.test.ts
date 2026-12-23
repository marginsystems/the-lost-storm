import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Content } from '../content/types.ts';
import { loadContent } from '../content/content.ts';
import { generateItem } from '../items.ts';
import { createWorld } from './create.ts';
import type { HudPart } from './hud.ts';
import { HUD_FRAME, hudHidden, hudView } from './hud.ts';
import type { ItemInstance, World } from './types.ts';

const real: Content = loadContent();

function newHero(): World {
  return createWorld(real, { seed: 2, save: null, opening: true });
}

function item(world: World, base: string): ItemInstance {
  const made: ItemInstance | null = generateItem(world.content, world.rng, world.nextItemUid, 1, base, null);
  if (made === null) throw new Error(`no item ${base}`);
  world.nextItemUid += 1;
  return made;
}

function parts(world: World): readonly HudPart[] {
  return hudView(world).parts;
}

function weaponBase(): string {
  const base = [...real.itemBases.values()].find((entry): boolean => entry.slot === 'weapon');
  if (base === undefined) throw new Error('no weapon base');
  return base.id;
}

void test('the journal opens the HUD but shows no frame yet: there is nothing to fight and nothing to spend', (): void => {
  const world: World = newHero();
  world.player.inventory[0] = item(world, 'worn_journal');
  assert.equal(hudHidden(world), false);
  assert.deepEqual(parts(world), []);
  assert.deepEqual(hudView(world).slots, []);
});

void test('his first weapon brings the frame: life and the bag', (): void => {
  const world: World = newHero();
  world.player.inventory[0] = item(world, 'worn_journal');
  world.player.equipped.weapon = item(world, weaponBase());
  assert.deepEqual(parts(world), [...HUD_FRAME]);
});

void test('a weapon still in the bag brings the frame too', (): void => {
  const world: World = newHero();
  world.player.inventory[0] = item(world, weaponBase());
  assert.deepEqual(parts(world), [...HUD_FRAME]);
});

void test('each later piece comes with the thing it is for, and none ever leaves', (): void => {
  const world: World = newHero();
  world.player.equipped.weapon = item(world, weaponBase());
  const steps: readonly { readonly brings: readonly HudPart[]; readonly happen: () => void }[] = [
    { brings: ['xp'], happen: (): void => { world.player.xp = 1; } },
    { brings: ['map'], happen: (): void => { world.player.waypoints.push('hall_of_time'); } },
    { brings: ['character', 'chart'], happen: (): void => { world.player.level = 2; world.player.xp = 0; } },
  ];
  let before: readonly HudPart[] = parts(world);
  for (const step of steps) {
    step.happen();
    const now: readonly HudPart[] = parts(world);
    assert.deepEqual(now.filter((part: HudPart): boolean => !before.includes(part)).toSorted(), [...step.brings].toSorted());
    for (const part of before) assert.equal(now.includes(part), true, part);
    before = now;
  }
});

void test('the character sheet comes with the first gear beside the weapon, never with the clothes he wakes in', (): void => {
  const world: World = newHero();
  world.player.equipped.weapon = item(world, weaponBase());
  assert.equal(parts(world).includes('character'), false);
  const glove = [...real.itemBases.values()].find((entry): boolean => entry.slot === 'hands');
  assert.ok(glove !== undefined);
  world.player.equipped.hands = item(world, glove.id);
  assert.equal(parts(world).includes('character'), true);
});

void test('a skill point in hand brings the skill tree before level 2', (): void => {
  const world: World = newHero();
  world.player.equipped.weapon = item(world, weaponBase());
  world.player.skillPoints = 1;
  assert.equal(parts(world).includes('chart'), true);
});

void test('a character who has walked past two places has the map even with no waypoint', (): void => {
  const world: World = newHero();
  world.player.visited.push('hall_of_time');
  assert.equal(parts(world).includes('map'), false);
  world.player.visited.push('hideout');
  assert.equal(parts(world).includes('map'), true);
});
