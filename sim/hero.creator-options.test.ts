import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../test/support.ts';
import { DEFAULT_APPEARANCE } from './appearance.ts';
import type { CreatorFrame, HeroAppearance } from './appearance.ts';
import { loadContent } from './content/content.ts';
import type { Content, ZoneDef } from './content/types.ts';
import { heroRig } from './hero.ts';
import { readSave, toSave } from './save.ts';
import { frameOf, heroBase, lookOf, wearKey, wornBasesOf, zoneCharacterNeeds } from './wear.ts';
import { createWorld } from './world/create.ts';
import { stepWorld } from './world/step.ts';
import type { World } from './world/types.ts';

const CONTENT: Content = loadContent();
const OPENING: ZoneDef = must(CONTENT.zones.get(must(CONTENT.world.opening, 'opening id')), 'opening zone');
const OPTIONS: Readonly<Record<CreatorFrame, readonly string[]>> = {
  man: ['hair_cropped', 'hair_man_half_tie', 'hair_man_quiff', 'hair_man_low_tie', 'hair_man_long'],
  woman: ['hair_bob', 'hair_braid', 'hair_sidepart', 'hair_knot', 'hair_woman_long'],
};
const FRAMES: readonly CreatorFrame[] = ['man', 'woman'];

void test('both bodies keep their own hairstyles and color indices through saves and helmet changes', (): void => {
  for (const hero of FRAMES) {
    const rig: string = heroRig(CONTENT, hero);
    const frame: string = frameOf(CONTENT, rig);
    for (const [index, hair] of OPTIONS[hero].entries()) {
      const hairStyle: number = index + 1;
      const appearance: HeroAppearance = { ...DEFAULT_APPEARANCE, hairStyle, skinTone: hairStyle, hairColor: hairStyle, eyeColor: hairStyle };
      const world: World = createWorld(CONTENT, { hero, seed: 3, save: null, opening: true });
      stepWorld(world, [{ type: 'hero', hero, appearance }], 0);
      const save = must(readSave(CONTENT, structuredClone(toSave(world))), 'saved character');
      assert.deepEqual(save.appearance, appearance);
      const restored: World = createWorld(CONTENT, { seed: 3, save });
      assert.deepEqual(restored.player.appearance, appearance);
      const base: readonly string[] = heroBase(CONTENT, rig, restored.player.appearance);
      assert.deepEqual(lookOf(CONTENT, rig, base, null).wearables.filter((id: string): boolean => CONTENT.wearables.get(id)?.region === 'hair'), [hair]);
      assert.ok(!lookOf(CONTENT, rig, base, wornBasesOf({ head: 'iron_helm' })).wearables.includes(hair));
      assert.ok(lookOf(CONTENT, rig, base, wornBasesOf({ head: 'lens_mask' })).wearables.includes(hair));
      assert.ok(zoneCharacterNeeds(CONTENT, OPENING, null, hero, null, appearance).wearables.has(wearKey(frame, hair)));
    }
  }
});
