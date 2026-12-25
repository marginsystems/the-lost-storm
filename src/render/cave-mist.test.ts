import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { ZoneDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import { CAVE_MIST, zoneAmbience } from './cave-mist.ts';
import { caveWallLook } from './cave-wall-look.ts';

const zones: ReadonlyMap<string, ZoneDef> = loadContent().zones;

void test('the mist of every walled cave leaves the black behind the rock black', (): void => {
  const caves: readonly ZoneDef[] = [...zones.values()].filter((zone: ZoneDef): boolean => caveWallLook(zone) !== null);
  assert.ok(caves.length > 0);
  for (const cave of caves) assert.ok(zoneAmbience(cave).haze.lit > 0, cave.id);
});

void test('a cave without a limit of its own takes the shared one and keeps the rest of its look', (): void => {
  const cave: ZoneDef = must(zones.get('under_hall_2'), 'under_hall_2');
  const bare: ZoneDef = { ...cave, ambience: { ...cave.ambience, haze: { ...cave.ambience.haze, lit: 0 } } };
  assert.deepEqual(zoneAmbience(bare), { ...bare.ambience, haze: { ...bare.ambience.haze, lit: CAVE_MIST.lit } });
  const own: ZoneDef = { ...cave, ambience: { ...cave.ambience, haze: { ...cave.ambience.haze, lit: 0.3 } } };
  assert.equal(zoneAmbience(own), own.ambience);
});

void test('a zone without cave walls keeps its mist as it is', (): void => {
  for (const zone of zones.values()) if (caveWallLook(zone) === null) assert.equal(zoneAmbience(zone), zone.ambience, zone.id);
});
