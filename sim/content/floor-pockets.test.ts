import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content.ts';
import { floorPockets } from './floor-pockets.ts';
import type { FloorPocket, FloorShape } from './floor-pockets.ts';
import type { ZoneDef } from './types.ts';

function open(tiles: readonly string[], extra: Partial<FloorShape> = {}): FloorShape {
  return { tiles, floors: { c: 'cobble' }, walls: null, terrain: null, ...extra };
}

function faults(pockets: readonly FloorPocket[]): string[] {
  return pockets.map((pocket: FloorPocket): string => `${pocket.fault}:${pocket.cells.length}`);
}

void test('a single cut cell inside the floor is a small pocket', (): void => {
  assert.deepEqual(faults(floorPockets(open(['     ', ' ccc ', ' c c ', ' ccc ', '     ']))), ['small:1']);
});

void test('a diagonal chain of cut cells is a small pocket however it is drawn', (): void => {
  const tiles: string[] = ['        ', ' cccccc ', ' c cccc ', ' cc ccc ', ' ccc cc ', ' cccccc ', '        '];
  assert.deepEqual(faults(floorPockets(open(tiles))), ['small:1', 'small:1', 'small:1']);
});

void test('a long one-cell slot is thin even when it is large', (): void => {
  const tiles: string[] = ['            ', ' cccccccccc ', ' c          ', ' cccccccccc ', '            '];
  assert.deepEqual(faults(floorPockets(open(tiles))), []);
  const closed: string[] = ['             ', ' ccccccccccc ', ' c         c ', ' ccccccccccc ', '             '];
  assert.deepEqual(faults(floorPockets(open(closed))), ['thin:9']);
});

void test('a courtyard of three by three or more is allowed', (): void => {
  const tiles: string[] = ['       ', ' ccccc ', ' c   c ', ' c   c ', ' c   c ', ' ccccc ', '       '];
  assert.deepEqual(faults(floorPockets(open(tiles))), []);
});

void test('open ground reaching the edge of the map is not a pocket', (): void => {
  assert.deepEqual(faults(floorPockets(open(['ccc', 'c  ', 'ccc']))), []);
});

void test('a tile with no surface counts as open ground', (): void => {
  assert.deepEqual(faults(floorPockets(open(['     ', ' ccc ', ' cxc ', ' ccc ', '     ']))), ['small:1']);
});

void test('walled and terraced zones draw their own sides and are not checked', (): void => {
  const tiles: string[] = ['     ', ' ccc ', ' c c ', ' ccc ', '     '];
  assert.deepEqual(faults(floorPockets(open(tiles, { walls: { height: 3 } }))), []);
  assert.deepEqual(faults(floorPockets(open(tiles, { terrain: { levels: [] } }))), []);
});

void test('no zone cuts small or thin pockets into an open floor', (): void => {
  const found: string[] = [...loadContent().zones.values()].flatMap((zone: ZoneDef): string[] =>
    floorPockets(zone).map((pocket: FloorPocket): string => `${zone.id}: ${pocket.fault} pocket of ${pocket.cells.length} at column ${pocket.cells[0]?.column ?? -1}, row ${pocket.cells[0]?.row ?? -1}`),
  );
  assert.deepEqual(found, []);
});

void test('mixed floor materials leave no gaps where a room border meets its inlay', (): void => {
  const tiles: string[] = ['llfffffffll', 'll mmmmm ll', 'llfmfffmfll', 'll mmmmmlll', 'llfffffffll'];
  const floors = { l: 'ledge', f: 'flagstone', m: 'marble' };
  const corners: FloorPocket[] = floorPockets(open(tiles, { floors }));
  assert.deepEqual(corners.map((pocket: FloorPocket): string => {
    assert.equal(pocket.fault, 'small');
    assert.equal(pocket.cells.length, 1);
    return `${pocket.cells[0]?.column},${pocket.cells[0]?.row}`;
  }).toSorted(), ['2,1', '2,3', '8,1']);
  const repaired: string[] = tiles.map((row: string): string => row.replaceAll(' ', 'l'));
  assert.deepEqual(floorPockets(open(repaired, { floors })), []);
});
