import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_APPEARANCE, type HeroAppearance } from './appearance.ts';
import { loadContent } from './content/content.ts';
import { memberSave, toSave, type SaveData } from './save.ts';
import { createWorld } from './world/create.ts';
import { joinParty } from './world/party-join.ts';
import type { PlayerState, World } from './world/types.ts';

void test('a party save follows the member’s current appearance and omits it when absent', (): void => {
  const world: World = createWorld(loadContent(), { seed: 3, save: null });
  const appearance: HeroAppearance = { ...DEFAULT_APPEARANCE, hairStyle: 4, beardStyle: 2 };
  const base: SaveData = { ...toSave(world), appearance };
  const member: PlayerState = joinParty(world, base, world.player.pos);
  assert.deepEqual(memberSave(world, member, base).appearance, appearance);
  delete member.appearance;
  assert.ok(!Object.hasOwn(memberSave(world, member, base), 'appearance'));
});
