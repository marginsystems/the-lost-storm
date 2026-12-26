import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group } from 'three';
import { loadContent } from '../sim/content/content.ts';
import type { ZoneDef } from '../sim/content/types.ts';
import { zoneOf } from '../test/support.ts';
import type { PlaceMarkers } from './render/place-markers.ts';
import type { ZoneView } from './render/zone-view.ts';
import type { MarkersAhead, ZoneStage } from './zone-stage.ts';
import { createZoneStage } from './zone-stage.ts';

const ZONE: ZoneDef = zoneOf(loadContent(), 'hideout');

function plainView(): ZoneView {
  return {
    zone: ZONE,
    group: new Group(),
    torches: [],
    flames: [],
    lightsVersion: 0,
    ready: Promise.resolve(),
    setGraphics: (): void => undefined,
    withLamps: <T>(_lamps: number, work: () => T): T => work(),
    update: (): void => undefined,
    takeLifeEvents: (): [] => [],
    wayLight: (): null => null,
    dispose: (): void => undefined,
  };
}

function plainMarkers(): PlaceMarkers {
  return { ready: Promise.resolve(), update: (): number => 0, aim: (): void => undefined, use: (): void => undefined, pick: (): null => null, dispose: (): void => undefined };
}

function bench(): { readonly zones: ZoneStage; readonly here: (() => boolean)[] } {
  const here: (() => boolean)[] = [];
  const zones: ZoneStage = createZoneStage({
    build: (): Promise<ZoneView> => Promise.resolve(plainView()),
    stand: plainView,
    next: { begin: (): Promise<null> => Promise.resolve(null), files: (): Promise<boolean> => Promise.resolve(false), take: (): Promise<null> => Promise.resolve(null) },
    placeAhead: (): MarkersAhead => ({ root: new Group(), markers: plainMarkers() }),
    place: plainMarkers,
    keep: (): void => undefined,
    release: (): void => undefined,
    preload: (): void => undefined,
    preloadHere: (live: () => boolean): void => void here.push(live),
    prepare: (): void => undefined,
  }, plainView());
  return { zones, here };
}

void test('loading an area ahead stops when that area is built', async (): Promise<void> => {
  const { zones, here } = bench();
  zones.preloadHere();
  assert.equal(here[0]?.(), true);
  await zones.raise();
  assert.equal(here[0](), false);
});

void test('a second character takes over the loading from the first', (): void => {
  const { zones, here } = bench();
  zones.preloadHere();
  zones.preloadHere();
  assert.equal(here[0]?.(), false);
  assert.equal(here[1]?.(), true);
});
