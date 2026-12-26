import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { Group } from 'three';
import { loadContent } from '../sim/content/content.ts';
import type { Content, ZoneDef } from '../sim/content/types.ts';
import { plainRaisedView, plainZoneView } from '../test/next-area-support.ts';
import { zoneOf } from '../test/support.ts';
import type { PlaceMarkers } from './render/place-markers.ts';
import type { RaisedView, ZoneView } from './render/zone-view-types.ts';
import type { MarkersAhead, ZoneStage } from './zone-stage.ts';
import { createZoneStage } from './zone-stage.ts';

const CONTENT: Content = loadContent();
const HALL: ZoneDef = zoneOf(CONTENT, 'hall_of_time');

interface Bench {
  readonly zones: ZoneStage;
  readonly log: string[];
  readonly root: Object3D;
}

function bench(waiting: RaisedView | null): Bench {
  const log: string[] = [];
  const root: Group = new Group();
  const markers = (name: string): PlaceMarkers => ({ ready: Promise.resolve(), update: (): number => 0, aim: (): void => undefined, use: (): void => undefined, pick: (): null => null, dispose: (): void => void log.push(`dispose ${name}`) });
  const view = (name: string): ZoneView => {
    log.push(name);
    return plainZoneView(HALL);
  };
  const zones: ZoneStage = createZoneStage(
    {
      build: (): Promise<ZoneView> => Promise.resolve(view('build')),
      stand: (raised: RaisedView): ZoneView => view(`stand ${raised.zone.id}`),
      next: { begin: (): Promise<RaisedView | null> => Promise.resolve(waiting), files: (): Promise<boolean> => Promise.resolve(waiting !== null), take: (): Promise<RaisedView | null> => Promise.resolve(waiting) },
      place: (): PlaceMarkers => {
        log.push('place');
        return markers('markers');
      },
      placeAhead: (zone: ZoneDef): MarkersAhead => {
        log.push(`place ahead ${zone.id}`);
        return { root, markers: markers('markers ahead') };
      },
      keep: (): void => undefined,
      release: (): void => undefined,
      preload: (): void => undefined,
      preloadHere: (): void => undefined,
      prepare: (): void => undefined,
    },
    plainZoneView(HALL),
  );
  log.length = 0;
  return { zones, log, root };
}

void test('an area raised ahead is stood up at its door instead of being built', async (): Promise<void> => {
  const raised: RaisedView = plainRaisedView(HALL, []);
  const { zones, log } = bench(raised);
  assert.equal(await zones.raiseNext((): boolean => false), raised);
  await zones.raise();
  assert.deepEqual(log, ['stand hall_of_time', 'place']);
});

void test('with nothing raised ahead the area is built at the door', async (): Promise<void> => {
  const { zones, log } = bench(null);
  await zones.raise();
  assert.deepEqual(log, ['build', 'place']);
});

void test('the markers dressed ahead lend their looks until the real ones are ready, and go then', async (): Promise<void> => {
  const { zones, log, root } = bench(null);
  assert.deepEqual(await zones.markersAhead(HALL), [root]);
  await zones.raise();
  assert.deepEqual(log, ['place ahead hall_of_time', 'build', 'place']);
  zones.prepareNear();
  zones.prepareNear();
  await zones.raise();
  assert.deepEqual(log.slice(3), ['dispose markers ahead', 'build', 'place']);
});

void test('markers that lent their looks to an area that never got ready go when the next one stands', async (): Promise<void> => {
  const { zones, log } = bench(null);
  await zones.markersAhead(HALL);
  await zones.raise();
  await zones.raise();
  assert.deepEqual(log, ['place ahead hall_of_time', 'build', 'place', 'build', 'place', 'dispose markers ahead']);
});
