import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group } from 'three';
import { loadContent } from '../sim/content/content.ts';
import type { Content, ZoneDef } from '../sim/content/types.ts';
import { zoneOf } from '../test/support.ts';
import type { PlaceMarkers } from './render/place-markers.ts';
import type { ZoneView } from './render/zone-view.ts';
import type { MarkersAhead, ZoneParts, ZoneStage } from './zone-stage.ts';
import { createZoneStage } from './zone-stage.ts';

interface LitView extends ZoneView {
  lightsVersion: number;
}

interface Bench {
  readonly zones: ZoneStage;
  readonly log: string[];
  readonly first: LitView;
  readonly next: LitView;
  readonly live: (() => boolean)[];
}

const CONTENT: Content = loadContent();
const ZONE: ZoneDef = zoneOf(CONTENT, 'hideout');

function fakeView(name: string, log: string[]): LitView {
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
    dispose: (): void => void log.push(`dispose ${name}`),
  };
}

function fakeMarkers(name: string, log: string[]): PlaceMarkers {
  return {
    ready: Promise.resolve(),
    update: (): number => 0,
    aim: (): void => undefined,
    use: (): void => undefined,
    pick: (): null => null,
    dispose: (): void => void log.push(`dispose ${name}`),
  };
}

function bench(): Bench {
  const log: string[] = [];
  const live: (() => boolean)[] = [];
  const first: LitView = fakeView('first view', log);
  const next: LitView = fakeView('next view', log);
  let placed: number = 0;
  const parts: ZoneParts = {
    build: (): Promise<ZoneView> => {
      log.push('build');
      return Promise.resolve(next);
    },
    stand: (): ZoneView => next,
    next: { begin: (): Promise<null> => Promise.resolve(null), files: (): Promise<boolean> => Promise.resolve(false), take: (): Promise<null> => Promise.resolve(null) },
    placeAhead: (): MarkersAhead => ({ root: next.group, markers: fakeMarkers('markers ahead', log) }),
    place: (): PlaceMarkers => {
      placed += 1;
      log.push(`place ${placed}`);
      return fakeMarkers(`markers ${placed}`, log);
    },
    keep: (): void => void log.push('keep'),
    release: (): void => void log.push('release'),
    preload: (still: () => boolean): void => {
      log.push('preload');
      live.push(still);
    },
    preloadHere: (still: () => boolean): void => {
      log.push('preload here');
      live.push(still);
    },
    prepare: (): void => void log.push('prepare'),
  };
  return { zones: createZoneStage(parts, first), log, first, next, live };
}

void test('the first zone is kept and gets its markers without releasing anything', (): void => {
  const { zones, log, first } = bench();
  assert.equal(zones.view, first);
  assert.deepEqual(log, ['keep', 'place 1']);
});

void test('a zone change disposes the old zone before it builds the new one, and shows the new one after', async (): Promise<void> => {
  const { zones, log, next } = bench();
  const before: PlaceMarkers = zones.markers;
  log.length = 0;
  zones.clear();
  await zones.raise();
  assert.deepEqual(log, ['dispose markers 1', 'dispose first view', 'build', 'release', 'preload', 'place 2']);
  assert.equal(zones.view, next);
  assert.notEqual(zones.markers, before);
});

void test('preloading the near zones stops counting once the hero has moved on', async (): Promise<void> => {
  const { zones, live } = bench();
  zones.preloadNear();
  assert.equal(live[0]?.(), true);
  await zones.raise();
  assert.equal(live[0](), false);
  assert.equal(live[1]?.(), true);
});

void test('flames are handed out once per change of light, and again for a new zone', async (): Promise<void> => {
  const { zones, first } = bench();
  assert.notEqual(zones.relit(), null);
  assert.equal(zones.relit(), null);
  first.lightsVersion = 1;
  assert.equal(zones.relit(), first.flames);
  first.lightsVersion = 0;
  zones.relit();
  await zones.raise();
  assert.equal(zones.relit(), zones.view.flames);
});
