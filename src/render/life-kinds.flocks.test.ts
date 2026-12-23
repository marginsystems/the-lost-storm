import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { ZoneDef } from '../../sim/content/zone-types.ts';
import { must } from '../../test/support.ts';
import { LIFE } from './life-data.ts';

const RING: { readonly points: number } = { points: 24 };

function floorAt(zone: ZoneDef, x: number, z: number): boolean {
  const letter: string | undefined = zone.tiles[Math.floor(z / zone.cellSize)]?.[Math.floor(x / zone.cellSize)];
  return letter !== undefined && letter.trim() !== '';
}

void test('a flock that circles all the time does so beside the floor, never between the camera and a fight', (): void => {
  const zones: ReadonlyMap<string, ZoneDef> = loadContent().zones;
  for (const place of LIFE.places.filter((entry): boolean => entry.frame === 'zone')) {
    const zone: ZoneDef = must(zones.get(place.zone), place.zone);
    for (const group of place.groups.filter((entry): boolean => entry.habit === 'circle')) {
      const kind = must(LIFE.kinds.get(group.kind), group.kind);
      const reach: number = kind.form === 'bird' ? kind.circleRadius : 0;
      for (let index: number = 0; index < RING.points; index += 1) {
        const turn: number = index / RING.points * Math.PI * 2;
        assert.ok(!floorAt(zone, group.x + Math.cos(turn) * reach, group.z + Math.sin(turn) * reach), `${place.zone} ${group.kind}`);
      }
    }
  }
});
