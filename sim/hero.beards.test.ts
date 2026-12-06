import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../test/support.ts';
import { CREATOR_BEARD, DEFAULT_APPEARANCE } from './appearance.ts';
import type { HeroAppearance } from './appearance.ts';
import { loadContent } from './content/content.ts';
import type { Content } from './content/types.ts';
import { readSave, toSave } from './save.ts';
import { createWorld } from './world/create.ts';
import { stepWorld } from './world/step.ts';
import type { World } from './world/types.ts';

const CONTENT: Content = loadContent();

void test('the Man keeps his beard selection through the creator command and a save roundtrip', (): void => {
  const world: World = createWorld(CONTENT, { hero: 'man', seed: 3, save: null, opening: true });
  for (let index: number = 1; index <= CREATOR_BEARD.length; index += 1) {
    const appearance: HeroAppearance = { ...DEFAULT_APPEARANCE, beardStyle: index, hairColor: 5 };
    stepWorld(world, [{ type: 'hero', hero: 'man', appearance }], 0);
    const save = must(readSave(CONTENT, structuredClone(toSave(world))), 'saved beard');
    assert.deepEqual(createWorld(CONTENT, { seed: 3, save }).player.appearance, appearance);
  }
  stepWorld(world, [{ type: 'hero', hero: 'man', appearance: { ...DEFAULT_APPEARANCE, beardStyle: 0 } }], 0);
  assert.deepEqual(world.player.appearance, DEFAULT_APPEARANCE);
});

void test('old saves stay clean shaven, invalid beard choices are ignored and only Man can keep one', (): void => {
  const man: World = createWorld(CONTENT, { hero: 'man', seed: 3, save: null, opening: true });
  const woman: World = createWorld(CONTENT, { hero: 'woman', seed: 3, save: null, opening: true });
  const appearance: HeroAppearance = { ...DEFAULT_APPEARANCE, beardStyle: 1 };
  assert.deepEqual(readSave(CONTENT, { ...toSave(man), appearance: DEFAULT_APPEARANCE })?.appearance, DEFAULT_APPEARANCE);
  for (const beardStyle of [0, -1, 1.5, '2', CREATOR_BEARD.length + 1]) {
    assert.deepEqual(readSave(CONTENT, { ...toSave(man), appearance: { ...appearance, beardStyle } })?.appearance, DEFAULT_APPEARANCE);
  }
  assert.deepEqual(readSave(CONTENT, { ...toSave(woman), appearance })?.appearance, DEFAULT_APPEARANCE);
  stepWorld(woman, [{ type: 'hero', hero: 'woman', appearance }], 0);
  assert.deepEqual(woman.player.appearance, DEFAULT_APPEARANCE);
});
