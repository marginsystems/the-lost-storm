import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group } from 'three';
import { loadContent } from '../sim/content/content.ts';
import type { Content, ZoneDef } from '../sim/content/types.ts';
import { gate, plainZoneView, type Gate } from '../test/next-area-support.ts';
import { zoneOf } from '../test/support.ts';
import type { PlaceMarkers } from './render/place-markers.ts';
import type { ZoneView } from './render/zone-view-types.ts';
import { createZoneStage, type MarkersAhead, type ZoneStage } from './zone-stage.ts';

const place = (): PlaceMarkers => ({ ready: Promise.resolve(), update: (): number => 0, aim: (): void => undefined, use: (): void => undefined, pick: (): null => null, dispose: (): void => undefined });

void test('a cold crossing stops old preloads and identifies the outgoing view before building a new one', async (): Promise<void> => {
  const content: Content = loadContent();
  const hall: ZoneDef = zoneOf(content, 'hall_of_time');
  const hideout: ZoneDef = zoneOf(content, 'hideout');
  const building: Gate = gate();
  const wait: Gate = gate();
  const loaders: (() => boolean)[] = [];
  const events: string[] = [];
  const preload = (live: () => boolean): void => void loaders.push(live);
  const zones: ZoneStage = createZoneStage({
    async build(replacing?: ZoneDef): Promise<ZoneView> {
      assert.equal(replacing, hall);
      events.push('build');
      building.open();
      await wait.promise;
      return plainZoneView(hideout);
    },
    stand: (): ZoneView => plainZoneView(hideout),
    next: { begin: (): Promise<null> => Promise.resolve(null), files: (): Promise<boolean> => Promise.resolve(false), take: (): Promise<null> => Promise.resolve(null) },
    placeAhead: (): MarkersAhead => ({ root: new Group(), markers: place() }),
    place,
    keep: (): void => undefined,
    release: (): void => void events.push('release'),
    preload,
    preloadHere: preload,
    prepare: (): void => undefined,
  }, plainZoneView(hall, (): void => void events.push('cleared')));
  zones.preloadNear();
  zones.preloadHere();
  const live = (): boolean[] => loaders.map((check: () => boolean): boolean => check());
  assert.deepEqual(live(), [true, true]);
  zones.clear();
  assert.deepEqual(live(), [false, false]);
  const raised: Promise<void> = zones.raise();
  await building.promise;
  assert.deepEqual(events, ['cleared', 'build']);
  wait.open();
  await raised;
  assert.deepEqual(events, ['cleared', 'build', 'release']);
  assert.deepEqual(live(), [false, false, true]);
});
