import type { BufferGeometry, InterleavedBufferAttribute } from 'three';
import { BufferAttribute } from 'three';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { simplifierReady } from './shadow-caster.ts';
import { shareWearGeometry } from './wearables.ts';

export const LEAN_SHAPE = {
  fromTriangles: 2600,
  fromPartTriangles: 300,
  keepShare: 0.25,
  keepError: 0.005,
  normalWeight: 0.5,
  textureWeight: 1,
  bendWeight: 32,
  positionStride: 3,
  traitStride: 8,
  bendAt: 5,
  jointsPerVertex: 4,
  verticesPerTriangle: 3,
  shortIndexVertices: 65535,
} as const;

type Attribute = BufferAttribute | InterleavedBufferAttribute;

interface Span {
  readonly start: number;
  readonly count: number;
  readonly materialIndex: number | undefined;
}

interface VertexData {
  readonly positions: Float32Array;
  readonly traits: Float32Array;
}

const TRAIT_WEIGHTS: readonly number[] = [LEAN_SHAPE.normalWeight, LEAN_SHAPE.normalWeight, LEAN_SHAPE.normalWeight, LEAN_SHAPE.textureWeight, LEAN_SHAPE.textureWeight, LEAN_SHAPE.bendWeight, LEAN_SHAPE.bendWeight, LEAN_SHAPE.bendWeight];

const leanOf: WeakMap<BufferGeometry, BufferGeometry> = new WeakMap<BufferGeometry, BufferGeometry>();
const fullOf: WeakMap<BufferGeometry, BufferGeometry> = new WeakMap<BufferGeometry, BufferGeometry>();

interface LeanIndex {
  readonly index: BufferAttribute;
  readonly spans: readonly Span[];
}

const indexOf: WeakMap<BufferAttribute, LeanIndex> = new WeakMap<BufferAttribute, LeanIndex>();

interface Centre {
  x: number;
  y: number;
  z: number;
  weight: number;
}

function longestSide(positions: Float32Array): number {
  let longest: number = 0;
  for (let axis: number = 0; axis < LEAN_SHAPE.positionStride; axis += 1) {
    let low: number = Infinity;
    let high: number = -Infinity;
    for (let at: number = axis; at < positions.length; at += LEAN_SHAPE.positionStride) {
      const value: number = positions[at] ?? 0;
      low = Math.min(low, value);
      high = Math.max(high, value);
    }
    longest = Math.max(longest, high - low);
  }
  return longest;
}

function jointCentres(positions: Float32Array, joints: Attribute, weights: Attribute): ReadonlyMap<number, Centre> {
  const centres: Map<number, Centre> = new Map<number, Centre>();
  for (let vertex: number = 0; vertex < joints.count; vertex += 1) {
    const at: number = vertex * LEAN_SHAPE.positionStride;
    for (let slot: number = 0; slot < LEAN_SHAPE.jointsPerVertex; slot += 1) {
      const weight: number = weights.getComponent(vertex, slot);
      if (weight <= 0) continue;
      const joint: number = joints.getComponent(vertex, slot);
      const centre: Centre = centres.get(joint) ?? { x: 0, y: 0, z: 0, weight: 0 };
      centre.x += (positions[at] ?? 0) * weight;
      centre.y += (positions[at + 1] ?? 0) * weight;
      centre.z += (positions[at + 2] ?? 0) * weight;
      centre.weight += weight;
      centres.set(joint, centre);
    }
  }
  return centres;
}

function markBends(geometry: BufferGeometry, { positions, traits }: VertexData): void {
  const joints: Attribute | undefined = geometry.attributes['skinIndex'];
  const weights: Attribute | undefined = geometry.attributes['skinWeight'];
  const size: number = longestSide(positions);
  if (joints === undefined || weights === undefined || size <= 0) return;
  const centres: ReadonlyMap<number, Centre> = jointCentres(positions, joints, weights);
  for (let vertex: number = 0; vertex < joints.count; vertex += 1) {
    const mark: Centre = { x: 0, y: 0, z: 0, weight: 0 };
    for (let slot: number = 0; slot < LEAN_SHAPE.jointsPerVertex; slot += 1) {
      const centre: Centre | undefined = centres.get(joints.getComponent(vertex, slot));
      const weight: number = weights.getComponent(vertex, slot);
      if (centre === undefined || weight <= 0) continue;
      const share: number = weight / (centre.weight * size);
      mark.x += centre.x * share;
      mark.y += centre.y * share;
      mark.z += centre.z * share;
    }
    traits.set([mark.x, mark.y, mark.z], vertex * LEAN_SHAPE.traitStride + LEAN_SHAPE.bendAt);
  }
}

function vertexData(geometry: BufferGeometry, position: Attribute): VertexData {
  const normal: Attribute | undefined = geometry.attributes['normal'];
  const uv: Attribute | undefined = geometry.attributes['uv'];
  const positions: Float32Array = new Float32Array(position.count * LEAN_SHAPE.positionStride);
  const traits: Float32Array = new Float32Array(position.count * LEAN_SHAPE.traitStride);
  for (let vertex: number = 0; vertex < position.count; vertex += 1) {
    positions.set([position.getX(vertex), position.getY(vertex), position.getZ(vertex)], vertex * LEAN_SHAPE.positionStride);
    const at: number = vertex * LEAN_SHAPE.traitStride;
    if (normal !== undefined) traits.set([normal.getX(vertex), normal.getY(vertex), normal.getZ(vertex)], at);
    if (uv !== undefined) traits.set([uv.getX(vertex), uv.getY(vertex)], at + LEAN_SHAPE.positionStride);
  }
  const data: VertexData = { positions, traits };
  markBends(geometry, data);
  return data;
}

function thinned(indices: Uint32Array, data: VertexData): Uint32Array {
  const triangles: number = indices.length / LEAN_SHAPE.verticesPerTriangle;
  if (triangles < LEAN_SHAPE.fromPartTriangles) return indices;
  const target: number = Math.floor(triangles * LEAN_SHAPE.keepShare) * LEAN_SHAPE.verticesPerTriangle;
  const [kept]: [Uint32Array, number] = MeshoptSimplifier.simplifyWithAttributes(indices, data.positions, LEAN_SHAPE.positionStride, data.traits, LEAN_SHAPE.traitStride, [...TRAIT_WEIGHTS], null, target, LEAN_SHAPE.keepError, ['LockBorder']);
  return kept.length === 0 ? indices : kept;
}

function leanIndex(geometry: BufferGeometry, position: Attribute, index: BufferAttribute): LeanIndex {
  const known: LeanIndex | undefined = indexOf.get(index);
  if (known !== undefined) return known;
  const data: VertexData = vertexData(geometry, position);
  const whole: Span = { start: 0, count: index.count, materialIndex: undefined };
  const groups: readonly Span[] = geometry.groups.length === 0 ? [whole] : geometry.groups.map((group): Span => ({ start: group.start, count: group.count, materialIndex: group.materialIndex }));
  const parts: Uint32Array[] = groups.map((group: Span): Uint32Array => thinned(Uint32Array.from({ length: group.count }, (_none: unknown, at: number): number => index.getX(group.start + at)), data));
  const total: number = parts.reduce((sum: number, part: Uint32Array): number => sum + part.length, 0);
  const joined: Uint16Array | Uint32Array = position.count > LEAN_SHAPE.shortIndexVertices ? new Uint32Array(total) : new Uint16Array(total);
  const spans: Span[] = [];
  let start: number = 0;
  parts.forEach((part: Uint32Array, at: number): void => {
    joined.set(part, start);
    spans.push({ start, count: part.length, materialIndex: groups[at]?.materialIndex });
    start += part.length;
  });
  const made: LeanIndex = { index: new BufferAttribute(joined, 1), spans };
  indexOf.set(index, made);
  return made;
}

export function leanShape(full: BufferGeometry): BufferGeometry {
  const known: BufferGeometry | undefined = leanOf.get(full);
  if (known !== undefined) return known;
  const position: Attribute | undefined = full.attributes['position'];
  const index: BufferAttribute | null = full.index;
  if (!simplifierReady() || position === undefined || index === null || full.morphAttributes['position'] !== undefined) return full;
  if (index.count < LEAN_SHAPE.fromTriangles * LEAN_SHAPE.verticesPerTriangle) return full;
  const { index: kept, spans }: LeanIndex = leanIndex(full, position, index);
  const lean: BufferGeometry = shareWearGeometry(full);
  lean.name = full.name;
  lean.setIndex(kept);
  if (full.groups.length > 0) for (const span of spans) lean.addGroup(span.start, span.count, span.materialIndex);
  full.addEventListener('dispose', (): void => lean.dispose());
  leanOf.set(full, lean);
  fullOf.set(lean, full);
  return lean;
}

export function fullShape(geometry: BufferGeometry): BufferGeometry {
  return fullOf.get(geometry) ?? geometry;
}
