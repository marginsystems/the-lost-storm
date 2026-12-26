import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group } from 'three';
import { loadContent } from '../sim/content/content.ts';
import type { World } from '../sim/world/types.ts';
import type { LoadProgress, ZonePart } from './cover/load-progress.ts';
import { createLoadProgress, ZONE_LOAD } from './cover/load-progress.ts';
import { worldIn } from '../test/support.ts';
import type { PlaceMarkers } from './render/place-markers.ts';
import type { ZoneView } from './render/zone-view.ts';
import type { GraphicsPreset } from './settings/settings.ts';
import { PRESETS } from './settings/settings.ts';
import type { BuiltZone } from './transition.ts';
import type { ZoneShowDeps } from './zone-show.ts';
import { createZoneShow } from './zone-show.ts';
import type { ZoneStage } from './zone-stage.ts';

function stageDeps(log: string[]): ZoneShowDeps {
  const note = (what: string): (() => void) => (): void => void log.push(what);
  const world: World = worldIn(loadContent(), 'hall_of_time', 7);
  const view: ZoneView = { zone: world.zone, group: new Group(), torches: [], flames: [], lightsVersion: 0, ready: Promise.resolve(), setGraphics: note('graphics'), withLamps: <T>(_lamps: number, work: () => T): T => work(), update: note('update'), takeLifeEvents: (): [] => [], wayLight: (): null => null, dispose: note('dispose') };
  const markers: PlaceMarkers = { ready: Promise.resolve(), update: (): number => 0, aim: note('aim'), use: note('use'), pick: (): null => null, dispose: note('dispose') };
  const zones: ZoneStage = {
    view,
    markers,
    clear: note('clear'),
    raise: (): Promise<void> => {
      log.push('raise');
      return Promise.resolve();
    },
    settled: (): Promise<void> => Promise.resolve(),
    relit: (): null => null,
    wayLight: (): null => null,
    wayComing: (): boolean => false,
    preloadNear: note('preload'),
    preloadHere: note('preload here'),
    raiseNext: (): Promise<null> => Promise.resolve(null),
    nextFiles: (): Promise<boolean> => Promise.resolve(false),
    markersAhead: (): Promise<[]> => Promise.resolve([]),
    prepareNear: note('prepare near'),
  };
  return {
    timers: { after: (): (() => void) => (): void => undefined },
    world,
    zones,
    stage: { setAmbience: note('ambience'), setOpeningEdgeAntialias: note('edges'), setHeroLight: note('hero light'), follow: note('follow'), render: note('render') },
    camera: { snap: note('snap') },
    actors: {
      raise: (): Promise<void> => {
        log.push('bodies');
        return Promise.resolve();
      },
    },
    effects: {
      setTorches: note('torches'),
      showKeepers: (): (() => void) => note('hide keepers'),
      warmMoments: (): Promise<void> => {
        log.push('moments');
        return Promise.resolve();
      },
      showWarm: (): (() => void) => {
        log.push('show warm');
        return note('hide warm');
      },
    },
    warm: (waitMs: number): Promise<void> => {
      log.push(`warm ${waitMs}`);
      return Promise.resolve();
    },
    characters: (): Promise<void> => {
      log.push('characters');
      return Promise.resolve();
    },
    weather: note('weather'),
    graphics: (): GraphicsPreset => PRESETS.high,
    waitMs: (): number => 5,
    clearOut: (): Promise<void> => {
      log.push('clear out');
      return Promise.resolve();
    },
    cleared: note('cleared'),
    arrived: note('arrived'),
  };
}

void test('a zone change includes moment figures in the warm pass and hides them after the covered draw', async (): Promise<void> => {
  const log: string[] = [];
  const show: () => Promise<BuiltZone> = createZoneShow(stageDeps(log));
  const built: BuiltZone = await show();
  await built.ready;
  assert.deepEqual(log, ['clear', 'cleared', 'characters', 'bodies', 'raise', 'ambience', 'hero light', 'edges', 'weather', 'graphics', 'torches', 'moments', 'snap', 'follow', 'show warm', 'warm 5', 'clear out', 'prepare near', 'arrived', 'render', 'hide warm']);
});

void test('the ground counts as raised only once the bodies stand on it, even when the wait for them ran out', async (): Promise<void> => {
  const progress: LoadProgress<ZonePart> = createLoadProgress(ZONE_LOAD);
  progress.begin();
  const arrivals: (() => void)[] = [];
  const show: () => Promise<BuiltZone> = createZoneShow({
    ...stageDeps([]),
    progress,
    timers: {
      after: (_ms: number, run: () => void): (() => void) => {
        queueMicrotask(run);
        return (): void => undefined;
      },
    },
    characters: (): Promise<void> => new Promise<void>((resolve: () => void): void => void arrivals.push(resolve)),
  });
  await show();
  assert.equal(progress.share, ZONE_LOAD.ground / 2);
  for (const arrive of arrivals) arrive();
  await new Promise<void>((resolve: () => void): void => void setImmediate(resolve));
  assert.equal(progress.share, ZONE_LOAD.ground);
});
