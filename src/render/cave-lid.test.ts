import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MeshBasicMaterial } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { ZoneDef } from '../../sim/content/types.ts';
import { isFloorCell, zoneColumns, zoneRows } from '../../sim/nav/layout.ts';
import { drained } from '../../sim/work.ts';
import { must } from '../../test/support.ts';
import type { LidShape } from './cave-lid.ts';
import { CAVE_LID, caveDark, caveLidShape } from './cave-lid.ts';
import { tileLift } from './terrain-lift.ts';

const zone: ZoneDef = must(loadContent().zones.get('under_hall'), 'under_hall');
const shape: LidShape = drained(caveLidShape(zone));
const size: number = zone.cellSize;

void test('the dark under and behind the rock takes no light and no fog', (): void => {
  const dark: MeshBasicMaterial = caveDark();
  assert.equal(dark.color.getHex(), 0);
  assert.equal(dark.fog, false);
  assert.equal(dark.type, 'MeshBasicMaterial');
});

function quads(): readonly (readonly number[])[] {
  const found: number[][] = [];
  for (let at: number = 0; at < shape.positions.length; at += 12) found.push(shape.positions.slice(at, at + 12));
  return found;
}

void test('the lid covers every cell of rock beside a path once and no cell of floor', (): void => {
  const covered: Map<string, number> = new Map<string, number>();
  for (const quad of quads()) {
    const [x = 0, , z = 0] = quad;
    for (let column: number = x / size; column < (quad[6] ?? 0) / size; column += 1) covered.set(`${column},${z / size}`, (covered.get(`${column},${z / size}`) ?? 0) + 1);
  }
  let beside: number = 0;
  for (let row: number = 1; row < zone.tiles.length - 1; row += 1) {
    for (let column: number = 1; column < (zone.tiles[0]?.length ?? 0) - 1; column += 1) {
      const times: number = covered.get(`${column},${row}`) ?? 0;
      if (isFloorCell(zone, column, row)) assert.equal(times, 0);
      else if (isFloorCell(zone, column - 1, row) || isFloorCell(zone, column, row - 1)) {
        beside += 1;
        assert.equal(times, 1, `${column}, ${row}`);
      }
    }
  }
  assert.ok(beside > 500);
});

void test('rock closes the view past every edge of the screen from every spot of the floor', (): void => {
  const closed: Set<string> = new Set<string>();
  for (const quad of quads()) {
    for (let column: number = (quad[0] ?? 0) / size; column < (quad[6] ?? 0) / size; column += 1) closed.add(`${column},${(quad[2] ?? 0) / size}`);
  }
  for (let row: number = 0; row < zoneRows(zone); row += 1) {
    for (let column: number = 0; column < zoneColumns(zone); column += 1) {
      if (!isFloorCell(zone, column, row)) continue;
      for (const [x, z] of [[-13, -13], [-30, 4], [4, -30], [13, 13], [30, -4], [-4, 30]] as const) {
        const at: readonly [number, number] = [column + Math.round(x / size), row + Math.round(z / size)];
        assert.ok(isFloorCell(zone, ...at) || closed.has(at.join(',')), `${column}, ${row} sees past ${at.join(', ')}`);
      }
    }
  }
});

void test('the lid stays under the floor it lies beside', (): void => {
  for (const [x = 0, y = 0, z = 0] of quads()) {
    const column: number = Math.round(x / size);
    const row: number = Math.round(z / size);
    for (const [dx, dz] of [[-1, 0], [0, -1], [-1, -1]] as const) {
      if (isFloorCell(zone, column + dx, row + dz)) assert.ok(y <= tileLift(zone, column + dx, row + dz, (column + dx + 0.5) * size, (row + dz + 0.5) * size) - CAVE_LID.drop + 1e-3);
    }
  }
});

void test('flat stretches share one piece', (): void => {
  assert.ok(quads().length < 12000, `${quads().length} pieces`);
});
