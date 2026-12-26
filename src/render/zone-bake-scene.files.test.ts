import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import { sampleBounceVolume } from '../three-kit/bounce-light/sample.ts';
import { zoneDirectionPath } from './zone-light-direction.ts';
import { WAKE_BAKE } from './wake-light-bake.ts';
import { bakeFingerprint, ZONE_BAKE, zoneBakePath, zoneBakeScene } from './zone-bake-scene.ts';
import { ZONE_LIGHT_BAKES } from './zone-light-bake.ts';
import { readZoneProbes, zoneProbePath, zoneProbeScene } from './zone-probes.ts';

void test('every zone light bake has its map in public, and no map lies there unlisted', (): void => {
  const maps: string[] = [];
  const content = loadContent();
  for (const [id, entry] of Object.entries(ZONE_LIGHT_BAKES.zones)) {
    maps.push(zoneBakePath(id));
    if (entry.directions === true) maps.push(zoneDirectionPath(id));
    if (entry.probes === undefined) continue;
    const zone = content.zones.get(id);
    assert.ok(zone);
    const scene = zoneBakeScene(content, zone);
    assert.equal(entry.probes, bakeFingerprint(scene, zoneProbeScene(content, zone, scene)), `Rebake probes for ${id}`);
    const path: string = zoneProbePath(id);
    maps.push(path);
    const volume = readZoneProbes(zone, entry.probes, readFileSync(join('public', path)), scene.lights.length);
    const at = zone.playerStart;
    const lit = sampleBounceVolume(volume, at.x, 1, at.z);
    assert.ok(lit.irradiance.some((value: number): boolean => value > 0));
    assert.ok(volume.directionData.some((value: number, i: number): boolean => i % 4 !== 3 && Math.abs(value - 128) > 16));
  }
  for (const map of maps) assert.ok(existsSync(join('public', map)), `${map} is missing`);
  const listed: ReadonlySet<string> = new Set<string>([...maps, WAKE_BAKE.path]);
  const lying: string[] = readdirSync(join('public', ZONE_BAKE.folder)).map((name: string): string => `${ZONE_BAKE.folder}/${name}`).filter((path: string): boolean => !listed.has(path));
  assert.deepEqual(lying, []);
});
