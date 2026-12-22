import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../content/content.ts';
import type { Content, ZoneDef } from '../content/types.ts';
import { evenGround, evenTile, floorAt, heightAt, standsAt } from './terrain.ts';

const LOOK = { stride: 1.37, margins: [0, 0.4], turns: 16, share: 0.5 } as const;
const content: Content = loadContent();
const ROUGH: readonly string[] = ['hideout', 'lava_depths', 'ledger_hall', 'still_heart', 'under_hall_2'];

function zoneOf(id: string): ZoneDef {
  const zone: ZoneDef | undefined = content.zones.get(id);
  assert.ok(zone !== undefined);
  return zone;
}

function reached(x: number, z: number, margin: number): { readonly x: number; readonly z: number }[] {
  const around = Array.from({ length: LOOK.turns }, (_: unknown, turn: number): { readonly x: number; readonly z: number } => {
    const angle: number = (turn / LOOK.turns) * Math.PI * 2;
    return { x: x + Math.cos(angle) * margin, z: z + Math.sin(angle) * margin };
  });
  return [{ x, z }, ...around];
}

void test('ground called even is all floor at one height, or no floor at all, everywhere within reach', (): void => {
  for (const id of ROUGH) {
    const zone: ZoneDef = zoneOf(id);
    const counts: Map<boolean | null, number> = new Map<boolean | null, number>();
    for (let z: number = -LOOK.stride; z < zone.tiles.length * zone.cellSize + LOOK.stride; z += LOOK.stride) {
      for (let x: number = -LOOK.stride; x < (zone.tiles[0]?.length ?? 0) * zone.cellSize + LOOK.stride; x += LOOK.stride) {
        for (const margin of LOOK.margins) {
          const even: boolean | null = evenGround(zone, x, z, margin);
          counts.set(even, (counts.get(even) ?? 0) + 1);
          if (even === null) continue;
          const points = reached(x, z, margin);
          assert.ok(points.every((point): boolean => floorAt(zone, point.x, point.z) === even), `${id} at ${x}, ${z}`);
          if (even) assert.equal(new Set<number>(points.map((point): number => heightAt(zone, point.x, point.z))).size, 1, `${id} at ${x}, ${z}`);
          assert.equal(standsAt(zone, x, z, margin), even);
        }
      }
    }
    assert.ok((counts.get(true) ?? 0) > 0 && (counts.get(false) ?? 0) > 0 && (counts.get(null) ?? 0) > 0, id);
  }
});

void test('a tile called even gives the same answer for every point on it', (): void => {
  const zone: ZoneDef = zoneOf('ledger_hall');
  const margin: number = content.player.radius;
  let decided: number = 0;
  let all: number = 0;
  for (let row: number = 0; row < zone.tiles.length; row += 1) {
    for (let column: number = 0; column < (zone.tiles[0]?.length ?? 0); column += 1) {
      all += 1;
      const even: boolean | null = evenTile(zone, column, row, margin);
      if (even === null) continue;
      decided += 1;
      for (const across of [0.01, 0.5, 0.99]) for (const down of [0.01, 0.5, 0.99]) assert.equal(standsAt(zone, (column + across) * zone.cellSize, (row + down) * zone.cellSize, margin), even);
    }
  }
  assert.ok(decided > all * LOOK.share);
});

void test('a tile off the map, or a margin wider than a tile, is left to be worked out point by point', (): void => {
  const zone: ZoneDef = zoneOf('ledger_hall');
  assert.equal(evenTile(zone, -1, 0, 0), null);
  assert.equal(evenTile(zone, 0, zone.tiles.length, 0), null);
  assert.equal(evenTile(zone, 0, 0, zone.cellSize), null);
  assert.equal(evenGround(zone, -zone.cellSize * 4, 0, 0), false);
});
