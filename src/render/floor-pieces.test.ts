import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BufferGeometry } from 'three';
import { Mesh, MeshBasicMaterial } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import { drained } from '../../sim/work.ts';
import { buildDescent } from '../../sim/world/descent-path.ts';
import type { CaveViews } from '../../test/cave-view-support.ts';
import { caveLevels, caveViews } from '../../test/cave-view-support.ts';
import { must, zoneOf } from '../../test/support.ts';
import type { FloorOrder, FloorPiece, PatchedFloor } from './floor-pieces.ts';
import { FLOOR_PIECES, floorOrderWork } from './floor-pieces.ts';
import type { ShapedFloor } from './floor-stack.ts';
import { FLOOR_STACK } from './floor-stack.ts';
import { GROUND_TERRAIN } from './ground-terrain.ts';
import { groundBatches } from './ground.ts';
import { GROUND_INDEX, pieceGeometry } from './layered-floor.ts';

interface Pinned {
  readonly id: string;
  readonly pieces: number;
  readonly triangles: number;
  readonly drawn: number;
  readonly draws: number;
}

const PINNED: readonly Pinned[] = [
  { id: 'under_hall', pieces: 98, triangles: 140_020, drawn: 12_100, draws: 7 },
  { id: 'under_hall_2', pieces: 116, triangles: 140_876, drawn: 13_200, draws: 9 },
  { id: 'under_hall_3', pieces: 114, triangles: 154_786, drawn: 13_000, draws: 8.1 },
];

const content: Content = loadContent();
const levels: readonly ZoneDef[] = caveLevels();

function floorOf(zone: ZoneDef): ShapedFloor {
  const floor: ShapedFloor | null = groundBatches(content, zone).floor;
  assert.ok(floor !== null, zone.id);
  return floor;
}

function quads(places: readonly (readonly [number, number])[]): PatchedFloor {
  const positions: number[] = [];
  const indices: number[] = [];
  const firstVertices: number[] = [];
  const firstIndices: number[] = [];
  for (const [x, z] of places) {
    const base: number = positions.length / 3;
    firstVertices.push(base);
    firstIndices.push(indices.length);
    positions.push(x, 0, z, x + 1, 0, z, x, 0, z + 1, x + 1, 0, z + 1);
    indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  }
  return { positions, indices, firstVertices, firstIndices };
}

function corners(floor: PatchedFloor, vertices: Uint32Array, indices: Uint32Array): string[] {
  const at = (index: number): string => {
    const vertex: number = (vertices[indices[index] ?? 0] ?? 0) * 3;
    return `${floor.positions[vertex]},${floor.positions[vertex + 2]}`;
  };
  return Array.from({ length: indices.length / 3 }, (_: unknown, triangle: number): string => `${at(triangle * 3)} ${at(triangle * 3 + 1)} ${at(triangle * 3 + 2)}`).toSorted();
}

void test('patches are put beside the others of their square, and every triangle keeps its corners and its winding', (): void => {
  const far: number = FLOOR_PIECES.metres;
  const floor: PatchedFloor = quads([[0, 0], [far, 0], [1, 0], [far + 1, 0], [0, far]]);
  const order: FloorOrder = drained(floorOrderWork(floor));
  assert.deepEqual(order.pieces.map((piece: FloorPiece): number => piece.vertices), [8, 8, 4]);
  assert.deepEqual([...order.vertices.subarray(0, 8)], [0, 1, 2, 3, 8, 9, 10, 11]);
  const same: Uint32Array = Uint32Array.from(floor.positions.keys());
  assert.deepEqual(corners(floor, order.vertices, order.indices), corners(floor, same, Uint32Array.from(floor.indices)));
});

void test('a patch that leans over the edge of its square stays whole, in the square that holds its middle', (): void => {
  const edge: number = FLOOR_PIECES.metres;
  const order: FloorOrder = drained(floorOrderWork(quads([[edge - 0.6, 0], [edge - 0.4, 0]])));
  assert.deepEqual(order.pieces.map((piece: FloorPiece): number => piece.vertices), [4, 4]);
});

void test('the pieces of a level follow each other without a gap, and none reaches into another one', (): void => {
  for (const zone of levels) {
    const floor: ShapedFloor = floorOf(zone);
    let vertex: number = 0;
    let index: number = 0;
    for (const piece of floor.pieces) {
      assert.deepEqual([piece.firstVertex, piece.firstIndex], [vertex, index], zone.id);
      for (const own of floor.indices.subarray(index, index + piece.indices)) assert.ok(own >= vertex && own < vertex + piece.vertices, zone.id);
      vertex += piece.vertices;
      index += piece.indices;
    }
    assert.deepEqual([vertex * 3, index], [floor.positions.length, floor.indices.length], zone.id);
  }
});

void test('a piece holds the same corners in its own arrays as the whole floor does', (): void => {
  const floor: ShapedFloor = floorOf(must(levels[1], 'level 2'));
  const piece: FloorPiece = must(floor.pieces[3], 'piece');
  const geometry: BufferGeometry = pieceGeometry(floor, piece);
  const index = must(geometry.index, 'index');
  assert.ok(index.array instanceof Uint16Array && piece.vertices <= GROUND_INDEX.narrowLimit);
  const lanes: readonly (readonly [string, Float32Array, number])[] = [
    ['position', floor.positions, 3],
    ['normal', floor.normals, 3],
    ['uv', floor.uvs, 2],
    ['floorShade', floor.shades, 1],
    ['floorSolid', floor.solid, 1],
    ['floorFringeLow', floor.fringeLow, FLOOR_STACK.lanes],
    ['floorFringeHigh', floor.fringeHigh, FLOOR_STACK.lanes],
    ['floorBlendLow', floor.blendLow, FLOOR_STACK.lanes],
    ['floorBlendHigh', floor.blendHigh, FLOOR_STACK.lanes],
  ];
  assert.deepEqual(Object.keys(geometry.attributes), lanes.map(([name]: readonly [string, Float32Array, number]): string => name));
  for (const [name, whole, width] of lanes) {
    const own = geometry.getAttribute(name);
    assert.deepEqual([own.count, own.itemSize], [piece.vertices, width], name);
    for (let at: number = 0; at < piece.indices; at += 1) {
      const local: number = index.getX(at);
      const from: number = floor.indices[piece.firstIndex + at] ?? 0;
      for (let lane: number = 0; lane < width; lane += 1) assert.equal(own.getComponent(local, lane), whole[from * width + lane], name);
    }
  }
});

void test('a piece reaches no further past its square than the ground is pushed about', (): void => {
  const paved: ZoneDef = buildDescent(content, zoneOf(content, 'mended_ways'), { zone: 'mended_ways', depth: 5, pins: [], route: { layout: 2, seed: 12345, choices: [] } });
  const size: number = FLOOR_PIECES.metres;
  for (const zone of [...levels, paved]) {
    const floor: ShapedFloor = floorOf(zone);
    for (const piece of floor.pieces) {
      for (const axis of [0, 2]) {
        let low: number = Infinity;
        let high: number = -Infinity;
        for (let vertex: number = piece.firstVertex; vertex < piece.firstVertex + piece.vertices; vertex += 1) {
          const value: number = floor.positions[vertex * 3 + axis] ?? 0;
          low = Math.min(low, value);
          high = Math.max(high, value);
        }
        const square: number = Math.floor((low + high) / 2 / size) * size;
        assert.ok(low >= square - GROUND_TERRAIN.jitter && high <= square + size + GROUND_TERRAIN.jitter, `${zone.id}: ${low} to ${high}`);
      }
    }
  }
});

void test('a cave draws the floor in view and no longer the whole level', (): void => {
  for (const pinned of PINNED) {
    const zone: ZoneDef = must(levels.find((level: ZoneDef): boolean => level.id === pinned.id), pinned.id);
    const floor: ShapedFloor = floorOf(zone);
    assert.deepEqual([floor.pieces.length, floor.indices.length / 3], [pinned.pieces, pinned.triangles], pinned.id);
    const material: MeshBasicMaterial = new MeshBasicMaterial();
    const seen: CaveViews = caveViews(zone, floor.pieces.map((piece: FloorPiece): Mesh => new Mesh(pieceGeometry(floor, piece), material)));
    assert.ok(seen.screen.triangles <= pinned.drawn, `${pinned.id}: ${seen.screen.triangles} triangles`);
    assert.ok(seen.screen.draws <= pinned.draws, `${pinned.id}: ${seen.screen.draws} draws`);
  }
});
