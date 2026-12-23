import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWorld } from '../sim/world/create.ts';
import type { Command, World } from '../sim/world/types.ts';
import { content, createMemoryStore } from '../test/backend-support.ts';
import type { Backend, KeyValueStore } from './backend/backend.ts';
import { createEpochs, SAVE_EPOCH } from './backend/epoch.ts';
import { createLocalBackend } from './backend/local.ts';
import { createSwitchableBackend } from './backend/switchable.ts';
import type { CharacterSwitch } from './character-switch.ts';
import { createCharacterSwitch } from './character-switch.ts';
import { createHeroPick } from './lobby/hero-pick.ts';
import type { BuiltZone } from './transition.ts';

interface Rig {
  readonly queue: Command[];
  readonly switcher: CharacterSwitch;
  readonly heard: string[];
}

const CHOSEN: Command = { type: 'hero', hero: 'woman' };

function rig(): Rig {
  const store: KeyValueStore = createMemoryStore();
  const world: World = createWorld(content, { seed: 1, save: null, opening: true, hero: 'man' });
  const queue: Command[] = [];
  const heard: string[] = [];
  const switcher: CharacterSwitch = createCharacterSwitch({
    content,
    world,
    backend: createSwitchableBackend((): Backend => createLocalBackend(content, store, createEpochs(SAVE_EPOCH))),
    store,
    pick: createHeroPick({
      content,
      chosen: world.player.hero,
      standing: () => world.player,
      entered: (): boolean => false,
      load: (): Promise<void> => Promise.resolve(),
      keep: (): void => undefined,
      restage: (): void => undefined,
      settled: (): Promise<void> => Promise.resolve(),
    }),
    queue,
    titleBar: { current: [] },
    rereads: [],
    forget: (): void => undefined,
    dress: (): Promise<void> => Promise.resolve(),
    areaAhead: (): void => undefined,
    standHero: (): Promise<void> => {
      heard.push(`${world.player.hero} stands`);
      return Promise.resolve();
    },
    rebuild: (): Promise<BuiltZone> => {
      heard.push(`area built around ${world.player.hero}`);
      return Promise.resolve({ ready: Promise.resolve() });
    },
  });
  return { queue, switcher, heard };
}

void test('the hero chosen in the lobby is dressed under the cover when the area is already up', async (): Promise<void> => {
  const { queue, switcher, heard } = rig();
  await switcher.ready();
  assert.deepEqual(heard, []);
  queue.push(CHOSEN);
  await switcher.ready();
  assert.deepEqual(heard, ['woman stands']);
  assert.deepEqual(queue, [CHOSEN]);
  await switcher.ready();
  assert.deepEqual(heard, ['woman stands']);
});

void test('an area built after the choice is built around the chosen hero, not the one who stood there before', async (): Promise<void> => {
  const { queue, switcher, heard } = rig();
  await switcher.switched();
  queue.push(CHOSEN);
  await switcher.ready();
  assert.deepEqual(heard, ['area built around woman']);
  assert.deepEqual(queue, [CHOSEN]);
});
