import type { Work } from '../../sim/work.ts';
import { drained } from '../../sim/work.ts';
import type { CornerLane, SharedCorners } from './floor-corners.ts';
import { sharedCornersWork } from './floor-corners.ts';
import type { GroundCells, GroundInCells } from './ground-runs.ts';
import { groundCellsWork } from './ground-runs.ts';

export const FLOOR_STACK = {
  slots: 8,
  most: 16,
  lanes: 4,
} as const;

export interface FloorCorner {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
}

export type CornerAlphas = readonly [number, number, number, number];

export interface FloorStack {
  readonly fringes: readonly string[];
  readonly blends: readonly string[];
  readonly surfaces: readonly string[];
  readonly blendShade: number;
  readonly positions: number[];
  readonly normals: number[];
  readonly uvs: number[];
  readonly shades: number[];
  readonly solid: number[];
  readonly fringeLow: number[];
  readonly fringeHigh: number[];
  readonly blendLow: number[];
  readonly blendHigh: number[];
  readonly indices: number[];
  readonly fringeOrder: number[];
  readonly blendOrder: number[];
}

export interface ShapedFloor {
  readonly fringes: readonly string[];
  readonly blends: readonly string[];
  readonly surfaces: readonly string[];
  readonly blendShade: number;
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  readonly shades: Float32Array;
  readonly solid: Float32Array;
  readonly fringeLow: Float32Array;
  readonly fringeHigh: Float32Array;
  readonly blendLow: Float32Array;
  readonly blendHigh: Float32Array;
  readonly indices: Uint32Array;
  readonly cells: GroundCells;
  readonly fringeOrder: readonly number[];
  readonly blendOrder: readonly number[];
}

export function createFloorStack(solids: readonly string[], fringes: readonly string[], blends: readonly string[], blendShade: number = 1): FloorStack | null {
  if (fringes.length > FLOOR_STACK.slots || blends.length > FLOOR_STACK.slots) return null;
  const surfaces: string[] = [...new Set([...solids, ...fringes, ...blends])];
  if (surfaces.length > FLOOR_STACK.most) return null;
  return { fringes, blends, surfaces, blendShade, positions: [], normals: [], uvs: [], shades: [], solid: [], fringeLow: [], fringeHigh: [], blendLow: [], blendHigh: [], indices: [], fringeOrder: [], blendOrder: [] };
}

export function surfaceLayer(stack: Pick<FloorStack, 'surfaces'>, surface: string): number | null {
  const known: number = stack.surfaces.indexOf(surface);
  return known >= 0 ? known : null;
}

function noteOrder(order: number[], alphas: readonly (readonly number[] | null)[]): void {
  alphas.forEach((alpha: readonly number[] | null, slot: number): void => {
    if (alpha !== null && !order.includes(slot)) order.push(slot);
  });
}

function pushSlots(low: number[], high: number[], alphas: readonly (readonly number[] | null)[], corner: number): void {
  for (let slot: number = 0; slot < FLOOR_STACK.slots; slot += 1) {
    const value: number = alphas[slot]?.[corner] ?? 0;
    if (slot < FLOOR_STACK.lanes) low.push(value);
    else high.push(value);
  }
}

export function floorQuad(stack: FloorStack, corners: readonly [FloorCorner, FloorCorner, FloorCorner, FloorCorner], uvs: readonly number[], shades: readonly number[], solid: string, fringes: readonly (CornerAlphas | null)[], blends: readonly (CornerAlphas | null)[]): boolean {
  const layer: number | null = surfaceLayer(stack, solid);
  if (layer === null) return false;
  const base: number = stack.positions.length / 3;
  corners.forEach((corner: FloorCorner, at: number): void => {
    stack.positions.push(corner.x, corner.y, corner.z);
    stack.normals.push(corner.nx, corner.ny, corner.nz);
    stack.uvs.push(uvs[at * 2] ?? 0, uvs[at * 2 + 1] ?? 0);
    stack.shades.push(shades[at] ?? 1);
    stack.solid.push(layer);
    pushSlots(stack.fringeLow, stack.fringeHigh, fringes, at);
    pushSlots(stack.blendLow, stack.blendHigh, blends, at);
  });
  stack.indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  noteOrder(stack.fringeOrder, fringes);
  noteOrder(stack.blendOrder, blends);
  return true;
}

export interface FloorPatch {
  readonly side: number;
  readonly corners: readonly FloorCorner[];
  readonly shades: readonly number[];
  readonly solid: string;
  readonly fringes: readonly (readonly number[] | null)[];
  readonly blends: readonly (readonly number[] | null)[];
}

export function floorPatch(stack: FloorStack, patch: FloorPatch): boolean {
  const layer: number | null = surfaceLayer(stack, patch.solid);
  if (layer === null) return false;
  const base: number = stack.positions.length / 3;
  patch.corners.forEach((corner: FloorCorner, at: number): void => {
    stack.positions.push(corner.x, corner.y, corner.z);
    stack.normals.push(corner.nx, corner.ny, corner.nz);
    stack.uvs.push(corner.x, corner.z);
    stack.shades.push(patch.shades[at] ?? 1);
    stack.solid.push(layer);
    pushSlots(stack.fringeLow, stack.fringeHigh, patch.fringes, at);
    pushSlots(stack.blendLow, stack.blendHigh, patch.blends, at);
  });
  for (let row: number = 0; row < patch.side - 1; row += 1) {
    for (let column: number = 0; column < patch.side - 1; column += 1) {
      const a: number = base + row * patch.side + column;
      const c: number = a + patch.side;
      stack.indices.push(a, c, a + 1, a + 1, c, c + 1);
    }
  }
  noteOrder(stack.fringeOrder, patch.fringes);
  noteOrder(stack.blendOrder, patch.blends);
  return true;
}

export function shapedFloor(stack: FloorStack): ShapedFloor {
  return drained(shapedFloorWork(stack));
}

function* copied({ values, width }: CornerLane, vertices: Uint32Array): Work<Float32Array> {
  yield;
  const copy: Float32Array = new Float32Array(vertices.length * width);
  for (const [vertex, from] of vertices.entries()) {
    for (let lane: number = 0; lane < width; lane += 1) copy[vertex * width + lane] = values[from * width + lane] ?? 0;
  }
  return copy;
}

export function* shapedFloorWork(stack: FloorStack): Work<ShapedFloor> {
  const lanes = {
    positions: { values: stack.positions, width: 3 },
    normals: { values: stack.normals, width: 3 },
    uvs: { values: stack.uvs, width: 2 },
    shades: { values: stack.shades, width: 1 },
    solid: { values: stack.solid, width: 1 },
    fringeLow: { values: stack.fringeLow, width: FLOOR_STACK.lanes },
    fringeHigh: { values: stack.fringeHigh, width: FLOOR_STACK.lanes },
    blendLow: { values: stack.blendLow, width: FLOOR_STACK.lanes },
    blendHigh: { values: stack.blendHigh, width: FLOOR_STACK.lanes },
  } as const;
  yield;
  const positions: Float32Array = Float32Array.from(stack.positions);
  yield;
  const { indices: ordered, cells }: GroundInCells = yield* groundCellsWork(positions, Uint32Array.from(stack.indices));
  const { vertices, indices }: SharedCorners = yield* sharedCornersWork(stack.positions, Object.values(lanes), ordered);
  return {
    fringes: stack.fringes,
    blends: stack.blends,
    surfaces: [...stack.surfaces],
    blendShade: stack.blendShade,
    positions: yield* copied(lanes.positions, vertices),
    normals: yield* copied(lanes.normals, vertices),
    uvs: yield* copied(lanes.uvs, vertices),
    shades: yield* copied(lanes.shades, vertices),
    solid: yield* copied(lanes.solid, vertices),
    fringeLow: yield* copied(lanes.fringeLow, vertices),
    fringeHigh: yield* copied(lanes.fringeHigh, vertices),
    blendLow: yield* copied(lanes.blendLow, vertices),
    blendHigh: yield* copied(lanes.blendHigh, vertices),
    indices,
    cells,
    fringeOrder: [...stack.fringeOrder],
    blendOrder: [...stack.blendOrder],
  };
}
