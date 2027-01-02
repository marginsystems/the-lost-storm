import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content/content.ts';
import type { Content, HeroDef } from './content/types.ts';
import type { WearableDef } from './content/wear-types.ts';
import { heroRig } from './hero.ts';
import { frameOf, heroBase, lookOf, seenCharacterNeeds, wearKey, wearModel, wornWearables, zoneCharacterNeeds } from './wear.ts';
import type { CharacterNeeds } from './wear.ts';
import { createWorld } from './world/create.ts';
import type { World } from './world/types.ts';
import { must } from '../test/support.ts';

const CONTENT: Content = loadContent();

function waking(hero: string): World {
  return createWorld(CONTENT, { seed: 3, save: null, opening: true, hero });
}

function modelsOf(needs: CharacterNeeds, frame: string): ReadonlySet<string> {
  return new Set<string>([...CONTENT.wearables.values()].filter((def: WearableDef): boolean => needs.wearables.has(wearKey(frame, def.id))).map((def: WearableDef): string => wearModel(def, frame)));
}

void test('what is seen first is the whole outfit, and only the layer under it is left for later', (): void => {
  for (const { id } of CONTENT.player.heroes) {
    const rig: string = heroRig(CONTENT, id);
    const frame: string = frameOf(CONTENT, rig);
    const { zone, player }: World = waking(id);
    const seen: CharacterNeeds = seenCharacterNeeds(CONTENT, zone, player.equipped, id);
    const all: CharacterNeeds = zoneCharacterNeeds(CONTENT, zone, player.equipped, id);
    for (const worn of lookOf(CONTENT, rig, heroBase(CONTENT, rig), player.equipped).wearables) assert.ok(seen.wearables.has(wearKey(frame, worn)), `${id} is drawn with ${worn}`);
    const underneath: ReadonlySet<string> = new Set<string>(wornWearables(CONTENT, rig, heroBase(CONTENT, rig), null).map((worn: string): string => wearKey(frame, worn)));
    for (const worn of all.wearables) assert.ok(seen.wearables.has(worn) || underneath.has(worn), `${id} would miss ${worn}`);
    assert.deepEqual([all.rigs, all.attachments], [seen.rigs, seen.attachments]);
  }
});

void test('a new man does not wait for the file that holds only his underclothes', (): void => {
  const man: HeroDef = must(CONTENT.player.heroes[0], 'first hero');
  const { zone, player }: World = waking(man.id);
  const under: string = 'models/wear/man/peasant.glb';
  assert.ok(modelsOf(zoneCharacterNeeds(CONTENT, zone, player.equipped, man.id), 'man').has(under));
  assert.ok(!modelsOf(seenCharacterNeeds(CONTENT, zone, player.equipped, man.id), 'man').has(under));
});

void test('a hero who takes a garment off needs the layer under it at once', (): void => {
  const man: HeroDef = must(CONTENT.player.heroes[0], 'first hero');
  const { zone, player }: World = waking(man.id);
  const seen: CharacterNeeds = seenCharacterNeeds(CONTENT, zone, { ...player.equipped, chest: null, legs: null }, man.id);
  assert.ok(seen.wearables.has(wearKey('man', 'undertunic')) && seen.wearables.has(wearKey('man', 'braies')));
});
