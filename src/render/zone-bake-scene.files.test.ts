import assert from 'node:assert/strict';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { zoneDirectionPath } from './zone-light-direction.ts';
import { WAKE_BAKE } from './wake-light-bake.ts';
import { ZONE_BAKE, zoneBakePath } from './zone-bake-scene.ts';
import { ZONE_LIGHT_BAKES } from './zone-light-bake.ts';

const LIMITS = {
  kilobytes: 160,
  bytesPerKilobyte: 1024,
} as const;

void test('every zone light bake has its map in public, small enough to load with the zone, and no map lies there unlisted', (): void => {
  const maps: readonly string[] = Object.keys(ZONE_LIGHT_BAKES.zones).flatMap((zone: string): readonly string[] =>
    ZONE_LIGHT_BAKES.zones[zone]?.directions === true ? [zoneBakePath(zone), zoneDirectionPath(zone)] : [zoneBakePath(zone)],
  );
  for (const map of maps) {
    const path: string = join('public', map);
    assert.ok(existsSync(path), `${path} is missing`);
    assert.ok(statSync(path).size <= LIMITS.kilobytes * LIMITS.bytesPerKilobyte, `${path} is over ${LIMITS.kilobytes} KB`);
  }
  const listed: ReadonlySet<string> = new Set<string>([...maps, WAKE_BAKE.path]);
  const lying: string[] = readdirSync(join('public', ZONE_BAKE.folder)).map((name: string): string => `${ZONE_BAKE.folder}/${name}`).filter((path: string): boolean => !listed.has(path));
  assert.deepEqual(lying, []);
});
