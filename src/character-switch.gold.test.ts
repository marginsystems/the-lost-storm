import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyEquipment } from '../sim/items.ts';
import { createWorld } from '../sim/world/create.ts';
import type { Command, World } from '../sim/world/types.ts';
import { content, createMemoryStore, makeSave, storedLocal } from '../test/backend-support.ts';
import type { Backend, KeyValueStore } from './backend/backend.ts';
import { createEpochs, SAVE_EPOCH } from './backend/epoch.ts';
import { createLocalBackend, SAVE_KEY } from './backend/local.ts';
import { createDeviceStash, serializeStashRecord, STASH_KEY } from './backend/shared-stash.ts';
import { createSwitchableBackend } from './backend/switchable.ts';
import { createCharacterSwitch } from './character-switch.ts';
import type { CharacterSwitch } from './character-switch.ts';
import { createHeroPick } from './lobby/hero-pick.ts';
import type { HeroPick } from './lobby/hero-pick.ts';
import type { BuiltZone } from './transition.ts';

function switcherFor(store: KeyValueStore, world: World): CharacterSwitch {
  const epochs = createEpochs(SAVE_EPOCH);
  const pick: HeroPick = createHeroPick({
    content,
    chosen: world.player.hero,
    standing: () => ({ level: world.player.level, xp: world.player.xp, equipped: emptyEquipment() }),
    entered: (): boolean => false,
    load: (): Promise<void> => Promise.resolve(),
    keep: (): void => undefined,
    restage: (): void => undefined,
    settled: (): Promise<void> => Promise.resolve(),
  });
  const queue: Command[] = [];
  return createCharacterSwitch({
    content,
    world,
    backend: createSwitchableBackend((): Backend => createLocalBackend(content, store, epochs, createDeviceStash(content, store, epochs))),
    store,
    pick,
    queue,
    titleBar: { current: [] },
    rereads: [],
    forget: (): void => undefined,
    dress: (): Promise<void> => Promise.resolve(),
    areaAhead: (): void => undefined,
    standHero: (): Promise<void> => Promise.resolve(),
    rebuild: (): Promise<BuiltZone> => Promise.resolve({ ready: Promise.resolve() }),
  });
}

void test('a character switched to in the same page takes the account gold', async (): Promise<void> => {
  const store: KeyValueStore = createMemoryStore();
  const world: World = createWorld(content, { seed: 1, save: makeSave(5, 0) });
  store.write(SAVE_KEY, storedLocal({ ...makeSave(8, 0), gold: 40 }));
  store.write(STASH_KEY, serializeStashRecord({ items: [], gold: 31_200, account: null, epoch: null, revision: null }));
  await switcherFor(store, world).switched();
  assert.equal(world.player.level, 8);
  assert.equal(world.player.gold, 31_200);
});
