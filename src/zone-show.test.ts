import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group } from 'three';
import { loadContent } from '../sim/content/content.ts';
import type { World } from '../sim/world/types.ts';
import { worldIn } from '../test/support.ts';
import type { PlaceMarkers } from './render/place-markers.ts';
import type { ZoneView } from './render/zone-view.ts';
import type { GraphicsPreset } from './settings/settings.ts';
import { PRESETS } from './settings/settings.ts';
import type { BuiltZone } from './transition.ts';
import { createZoneShow } from './zone-show.ts';
import type { ZoneStage } from './zone-stage.ts';

void test('a zone change includes moment figures in the warm pass and hides them after the covered draw', async (): Promise<void> => {
  const log: string[] = [];
  const note = (what: string): (() => void) => (): void => void log.push(what);
  const world: World = worldIn(loadContent(), 'hall_of_time', 7);
  const view: ZoneView = { zone: world.zone, group: new Group(), torches: [], flames: [], lightsVersion: 0, ready: Promise.resolve(), setGraphics: note('graphics'), update: note('update'), takeLifeEvents: (): [] => [], dispose: note('dispose') };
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
    preloadNear: note('preload'),
    prepareNear: note('prepare near'),
  };
  const show: () => Promise<BuiltZone> = createZoneShow({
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
  });
  const built: BuiltZone = await show();
  await built.ready;
  assert.deepEqual(log, ['clear', 'cleared', 'characters', 'bodies', 'raise', 'ambience', 'edges', 'hero light', 'weather', 'graphics', 'torches', 'moments', 'snap', 'follow', 'show warm', 'warm 5', 'clear out', 'prepare near', 'arrived', 'render', 'hide warm']);
});
