import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import { wearKey, zoneCharacterNeeds, type CharacterNeeds } from '../../sim/wear.ts';
import type { World } from '../../sim/world/types.ts';
import { worldIn, zoneOf } from '../../test/support.ts';
import { areaFiles } from './area-files.ts';
import { nearZonesOf, reachableZonesOf, zoneResources, type ZoneResources } from './zone-assets.ts';

const content: Content = loadContent();
const texture = (path: string): string => path;

void test('the Hall preloads its scenery and character gear without warming every other outfit', (): void => {
  const zone: ZoneDef = zoneOf(content, 'hall_of_time');
  const needs: CharacterNeeds = zoneCharacterNeeds(content, zone, null);
  const kept: ZoneResources = zoneResources(content, [zone]);
  const wanted: ZoneResources = zoneResources(content, [zone], needs);
  assert.deepEqual(wanted.models, kept.models);
  assert.ok(wanted.surfaces.size < kept.surfaces.size);
  for (const id of Object.values(zone.floors)) assert.ok(wanted.surfaces.has(id), id);
  for (const id of needs.attachments) {
    for (const surface of Object.values(content.attachments.get(id)?.surfaces ?? {})) assert.ok(wanted.surfaces.has(surface), surface);
  }
  const files: Set<string> = areaFiles(content, zone, texture, needs);
  const all: Set<string> = areaFiles(content, zone, texture);
  assert.ok(files.size < all.size);
  for (const file of files) assert.ok(all.has(file), file);
});

void test('a mobile request for a wearable and a weapon includes their maps, and retention still protects both', (): void => {
  const zone: ZoneDef = zoneOf(content, 'between');
  const empty: CharacterNeeds = { rigs: new Set(), wearables: new Set(), attachments: new Set() };
  const worn: CharacterNeeds = { ...empty, wearables: new Set([wearKey('man', 'lens_mask')]), attachments: new Set(['hand_axe']) };
  for (const id of ['mask_porcelain', 'forged_axe']) {
    assert.ok(!zoneResources(content, [zone], empty).surfaces.has(id), id);
    assert.ok(zoneResources(content, [zone], worn).surfaces.has(id), id);
    assert.ok(zoneResources(content, [zone]).surfaces.has(id), id);
  }
});

void test('phone file warming keeps open exits and flashes without downloading locked gates', (): void => {
  const hall: World = worldIn(content, 'hall_of_time', 1);
  hall.player.level = 1;
  const gate: ZoneDef = zoneOf(content, 'keepers_gate');
  assert.ok(nearZonesOf(hall).includes(gate));
  assert.ok(!reachableZonesOf(hall).includes(gate));
  assert.ok(reachableZonesOf(hall).includes(zoneOf(content, 'hideout')));
  hall.player.level = 8;
  assert.ok(reachableZonesOf(hall).includes(gate));
  const flash: World = worldIn(content, 'next_moment', 7);
  assert.ok(reachableZonesOf(flash).includes(zoneOf(content, 'between')));
});

void test('prioritizing a phone fetch keeps the other reachable navigation grids and skips locked exits', (): void => {
  const hall: World = worldIn(content, 'hall_of_time', 1);
  const gate: ZoneDef = zoneOf(content, 'keepers_gate');
  hall.player.level = 1;
  assert.deepEqual(reachableZonesOf(hall, gate), reachableZonesOf(hall));
  hall.player.level = 8;
  const all: ZoneDef[] = reachableZonesOf(hall);
  assert.ok(all.length > 1);
  for (const first of all) {
    const next: ZoneDef[] = reachableZonesOf(hall, first);
    assert.equal(next[0], first);
    assert.equal(next.length, all.length);
    assert.deepEqual(new Set(next), new Set(all));
  }
});
