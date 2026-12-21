import assert from 'node:assert/strict';
import { test } from 'node:test';
import { played, roundTrip, saveContent } from '../../test/save-support.ts';
import type { HeroAppearance } from '../appearance.ts';
import { toSave } from '../save.ts';
import { adoptWorld } from './adopt.ts';
import { createWorld } from './create.ts';
import type { MinionBrain } from './minion-types.ts';
import type { World } from './types.ts';

const brain: MinionBrain = (): null => null;
const LOOK: HeroAppearance = { physique: 1, hairStyle: 2, skinTone: 1, hairColor: 1, eyeColor: 1 };

void test('switching to a character with no saved look does not carry the last character look onto it', (): void => {
  const world: World = createWorld(saveContent, { seed: 1, save: null });
  world.player.appearance = LOOK;
  adoptWorld(world, { seed: 2, save: roundTrip(played()) });
  assert.equal(world.player.appearance, undefined);
  assert.equal(toSave(world).appearance, undefined);
  world.player.appearance = LOOK;
  adoptWorld(world, { seed: 3, save: null, opening: true });
  assert.equal(world.player.appearance, undefined);
});

void test('switching character keeps the trained brain the Echoes were given', (): void => {
  const world: World = createWorld(saveContent, { seed: 1, save: null });
  world.minionBrain = brain;
  adoptWorld(world, { seed: 2, save: null });
  assert.equal(world.minionBrain, brain);
});
