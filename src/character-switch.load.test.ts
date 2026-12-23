import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWorld } from '../sim/world/create.ts';
import type { World } from '../sim/world/types.ts';
import { content, createMemoryStore, makeSave, storedLocal } from '../test/backend-support.ts';
import type { Backend, KeyValueStore } from './backend/backend.ts';
import { createEpochs, SAVE_EPOCH } from './backend/epoch.ts';
import { createLocalBackend, SAVE_KEY } from './backend/local.ts';
import { createSwitchableBackend } from './backend/switchable.ts';
import type { CharacterSwitch } from './character-switch.ts';
import { createCharacterSwitch } from './character-switch.ts';
import type { ArrivalPart, LoadProgress, Report } from './cover/load-progress.ts';
import { ARRIVAL_LOAD, createLoadProgress } from './cover/load-progress.ts';
import { createHeroPick } from './lobby/hero-pick.ts';
import type { BuiltZone } from './transition.ts';

interface Rig {
  readonly store: KeyValueStore;
  readonly load: LoadProgress<ArrivalPart>;
  readonly switcher: CharacterSwitch;
  readonly building: { report: Report | null; finish: () => void };
}

function rig(): Rig {
  const store: KeyValueStore = createMemoryStore();
  const world: World = createWorld(content, { seed: 1, save: makeSave(5, 0) });
  const load: LoadProgress<ArrivalPart> = createLoadProgress(ARRIVAL_LOAD);
  const building: { report: Report | null; finish: () => void } = { report: null, finish: (): void => undefined };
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
    queue: [],
    titleBar: { current: [] },
    rereads: [],
    forget: (): void => undefined,
    dress: (): Promise<void> => Promise.resolve(),
    rebuild: (): Promise<BuiltZone> => {
      building.report = load.reporter('world');
      return new Promise<BuiltZone>((resolve: (built: BuiltZone) => void): void => {
        building.finish = (): void => resolve({ ready: Promise.resolve() });
      });
    },
  });
  load.report('world', 1, 1);
  return { store, load, switcher, building };
}

void test('the area behind the title is not waited for again when the same character goes on', (): void => {
  const { load, switcher } = rig();
  load.begin(switcher.carried());
  load.report('interface', 1, 2);
  assert.equal(load.share, 0.5);
});

void test('a character with an area of their own starts the light from nothing, and it grows as that area is built', async (): Promise<void> => {
  const { store, load, switcher, building } = rig();
  store.write(SAVE_KEY, storedLocal(makeSave(8, 0)));
  await switcher.switched();
  load.begin(switcher.carried());
  assert.equal(load.share, 0);
  const ready: Promise<void> = switcher.ready();
  building.report?.(1, 2);
  assert.ok(Math.abs(load.share - ARRIVAL_LOAD.world / 2) < 1e-9);
  building.report?.(1, 1);
  building.finish();
  await ready;
  load.report('interface', 1, 1);
  assert.equal(load.share, 1);
  load.begin(switcher.carried());
  load.report('interface', 1, 2);
  assert.equal(load.share, 0.5);
});
