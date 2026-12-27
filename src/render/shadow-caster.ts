import type { BufferGeometry, InterleavedBufferAttribute, Matrix4, Object3D } from 'three';
import { BufferAttribute, BufferGeometry as Geometry, DoubleSide, Matrix4 as Transform, MeshDepthMaterial, ShaderMaterial, SkinnedMesh, Sphere, Vector3 } from 'three';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import type { Work } from '../../sim/work.ts';
import { drained } from '../../sim/work.ts';

export const SHADOW_CASTER = {
  mark: 'shadowCaster',
  jointsPerVertex: 4,
  drawNothing: -1,
  idleKept: 6,
  keepShare: 0.15,
  keepError: 0.02,
  enemyMaxTriangles: 480,
  enemyKeepError: 0.08,
  enemyFallbackError: 0.25,
  enemyHardError: 1,
  simplifyFrom: 64,
  verticesPerTriangle: 3,
  sliceVertices: 8192,
  boundsPadding: 1.5,
  offScreen: 'void main() {\n  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);\n}',
  noColour: 'void main() {\n  gl_FragColor = vec4(0.0);\n}',
} as const;

export interface SimplifyLimit {
  readonly maxTriangles?: number;
  readonly keepError?: number;
}

export const ENEMY_CASTER_LIMIT: SimplifyLimit = {
  maxTriangles: SHADOW_CASTER.enemyMaxTriangles,
  keepError: SHADOW_CASTER.enemyKeepError,
};

export interface CasterRange {
  readonly start: number;
  readonly count: number;
}

export interface CasterPiece {
  readonly geometry: BufferGeometry;
  readonly bindMatrix: Matrix4;
  readonly ranges: readonly CasterRange[] | null;
}

type Attribute = BufferAttribute | InterleavedBufferAttribute;

interface Skinned {
  readonly position: Attribute;
  readonly joints: Attribute;
  readonly weights: Attribute;
}

function skinned(geometry: BufferGeometry): Skinned | null {
  const position: Attribute | undefined = geometry.attributes['position'];
  const joints: Attribute | undefined = geometry.attributes['skinIndex'];
  const weights: Attribute | undefined = geometry.attributes['skinWeight'];
  if (position === undefined || joints === undefined || weights === undefined) return null;
  return { position, joints, weights };
}

export function castsTogether(geometry: BufferGeometry): boolean {
  return skinned(geometry) !== null;
}

function drawnIndices(geometry: BufferGeometry, vertices: number, ranges: readonly CasterRange[] | null): number[] {
  const index: BufferAttribute | null = geometry.index;
  const length: number = index === null ? vertices : index.count;
  const spans: readonly CasterRange[] = ranges ?? [{ start: 0, count: length }];
  const drawn: number[] = [];
  for (const span of spans) {
    const end: number = Math.min(length, span.start + span.count);
    for (let at: number = Math.max(0, span.start); at < end; at += 1) drawn.push(index === null ? at : index.getX(at));
  }
  return drawn;
}

export interface CasterArrays {
  readonly positions: Float32Array;
  readonly joints: Uint16Array;
  readonly weights: Float32Array;
  readonly indices: Uint32Array;
}

const simplifier: { ready: boolean } = { ready: false };

export async function casterSimplifierReady(): Promise<boolean> {
  if (!MeshoptSimplifier.supported) return false;
  try {
    await MeshoptSimplifier.ready;
  } catch {
    return false;
  }
  simplifier.ready = true;
  return true;
}

export function simplifierReady(): boolean {
  return simplifier.ready;
}

const WELD = { spare: 2, spread: 0x9e3779b1, seed: 0x811c9dc5, shift: 15, empty: -1 } as const;

function vertexHash(positionBits: Uint32Array, arrays: CasterArrays, weightBits: Uint32Array, vertex: number): number {
  const width: number = SHADOW_CASTER.jointsPerVertex;
  let hash: number = WELD.seed;
  const mix = (bits: number): void => {
    hash = Math.imul(hash ^ bits, WELD.spread);
    hash ^= hash >>> WELD.shift;
  };
  for (let axis: number = 0; axis < 3; axis += 1) mix(positionBits[vertex * 3 + axis] ?? 0);
  for (let joint: number = 0; joint < width; joint += 1) {
    mix(arrays.joints[vertex * width + joint] ?? 0);
    mix(weightBits[vertex * width + joint] ?? 0);
  }
  return hash >>> 0;
}

function bitsOf(values: Float32Array): Uint32Array {
  const unsigned: Float32Array = values.map((value: number): number => value + 0);
  return new Uint32Array(unsigned.buffer);
}

function sameRun(values: Uint32Array | Uint16Array, width: number, a: number, b: number): boolean {
  for (let at: number = 0; at < width; at += 1) if (values[a * width + at] !== values[b * width + at]) return false;
  return true;
}

export function weldCaster(arrays: CasterArrays): CasterArrays {
  return drained(weldWork(arrays));
}

function* weldWork(arrays: CasterArrays): Work<CasterArrays> {
  const width: number = SHADOW_CASTER.jointsPerVertex;
  const count: number = arrays.positions.length / 3;
  const positionBits: Uint32Array = bitsOf(arrays.positions);
  const weightBits: Uint32Array = bitsOf(arrays.weights);
  const same = (a: number, b: number): boolean => sameRun(positionBits, 3, a, b) && sameRun(arrays.joints, width, a, b) && sameRun(weightBits, width, a, b);
  const slots: number = 2 ** Math.ceil(Math.log2(Math.max(1, count) * WELD.spare));
  const table: Int32Array = new Int32Array(slots).fill(WELD.empty);
  const remap: Uint32Array = new Uint32Array(count);
  const kept: number[] = [];
  for (let vertex: number = 0; vertex < count; vertex += 1) {
    if (vertex % SHADOW_CASTER.sliceVertices === 0) yield;
    let slot: number = vertexHash(positionBits, arrays, weightBits, vertex) & (slots - 1);
    let found: number = table[slot] ?? WELD.empty;
    while (found !== WELD.empty && !same(kept[found] ?? 0, vertex)) {
      slot = (slot + 1) & (slots - 1);
      found = table[slot] ?? WELD.empty;
    }
    if (found === WELD.empty) {
      table[slot] = kept.length;
      found = kept.length;
      kept.push(vertex);
    }
    remap[vertex] = found;
  }
  yield;
  const positions: Float32Array = new Float32Array(kept.length * 3);
  const joints: Uint16Array = new Uint16Array(kept.length * width);
  const weights: Float32Array = new Float32Array(kept.length * width);
  kept.forEach((vertex: number, at: number): void => {
    positions.set(arrays.positions.subarray(vertex * 3, vertex * 3 + 3), at * 3);
    joints.set(arrays.joints.subarray(vertex * width, vertex * width + width), at * width);
    weights.set(arrays.weights.subarray(vertex * width, vertex * width + width), at * width);
  });
  const indices: Uint32Array = arrays.indices.map((vertex: number): number => remap[vertex] ?? 0);
  return { positions, joints, weights, indices };
}

export function simplifiedIndex(indices: Uint32Array, positions: Float32Array, limit?: SimplifyLimit): Uint32Array {
  const triangles: number = indices.length / SHADOW_CASTER.verticesPerTriangle;
  if (!simplifier.ready || triangles < SHADOW_CASTER.simplifyFrom) return indices;
  const maxTriangles: number | undefined = limit?.maxTriangles;
  const shareTarget: number = Math.floor(triangles * SHADOW_CASTER.keepShare);
  const targetTriangles: number = Math.max(1, maxTriangles === undefined ? shareTarget : Math.min(shareTarget, maxTriangles));
  const target: number = targetTriangles * SHADOW_CASTER.verticesPerTriangle;
  const error: number = limit?.keepError ?? SHADOW_CASTER.keepError;
  let [kept]: [Uint32Array, number] = MeshoptSimplifier.simplify(indices, positions, 3, target, error);
  if (maxTriangles !== undefined) {
    const capIndices: number = maxTriangles * SHADOW_CASTER.verticesPerTriangle;
    if (kept.length > capIndices) {
      const [second]: [Uint32Array, number] = MeshoptSimplifier.simplify(indices, positions, 3, target, SHADOW_CASTER.enemyFallbackError);
      if (second.length > 0 && second.length < kept.length) kept = second;
    }
    if (kept.length > capIndices) {
      const [third]: [Uint32Array, number] = MeshoptSimplifier.simplify(indices, positions, 3, target, SHADOW_CASTER.enemyHardError);
      if (third.length > 0 && third.length < kept.length) kept = third;
    }
  }
  return kept.length === 0 ? indices : kept;
}

export function casterGeometry(pieces: readonly CasterPiece[], anchorBind: Matrix4, limit?: SimplifyLimit): BufferGeometry {
  return drained(casterWork(pieces, anchorBind, limit));
}

export function* casterWork(pieces: readonly CasterPiece[], anchorBind: Matrix4, limit?: SimplifyLimit): Work<BufferGeometry> {
  const usable: { readonly piece: CasterPiece; readonly parts: Skinned }[] = pieces.flatMap((piece: CasterPiece): { readonly piece: CasterPiece; readonly parts: Skinned }[] => {
    const parts: Skinned | null = skinned(piece.geometry);
    return parts === null ? [] : [{ piece, parts }];
  });
  const total: number = usable.reduce((sum: number, entry: { readonly parts: Skinned }): number => sum + entry.parts.position.count, 0);
  const positions: Float32Array = new Float32Array(total * 3);
  const joints: Uint16Array = new Uint16Array(total * SHADOW_CASTER.jointsPerVertex);
  const weights: Float32Array = new Float32Array(total * SHADOW_CASTER.jointsPerVertex);
  const indices: number[] = [];
  const toAnchor: Transform = new Transform();
  const fromAnchor: Transform = new Transform().copy(anchorBind).invert();
  const point: Vector3 = new Vector3();
  let offset: number = 0;
  for (const { piece, parts } of usable) {
    toAnchor.multiplyMatrices(fromAnchor, piece.bindMatrix);
    for (let vertex: number = 0; vertex < parts.position.count; vertex += 1) {
      point.fromBufferAttribute(parts.position, vertex).applyMatrix4(toAnchor);
      const at: number = offset + vertex;
      if (at > 0 && at % SHADOW_CASTER.sliceVertices === 0) yield;
      positions[at * 3] = point.x;
      positions[at * 3 + 1] = point.y;
      positions[at * 3 + 2] = point.z;
      for (let joint: number = 0; joint < SHADOW_CASTER.jointsPerVertex; joint += 1) {
        joints[at * SHADOW_CASTER.jointsPerVertex + joint] = parts.joints.getComponent(vertex, joint);
        weights[at * SHADOW_CASTER.jointsPerVertex + joint] = parts.weights.getComponent(vertex, joint);
      }
    }
    for (const drawn of drawnIndices(piece.geometry, parts.position.count, piece.ranges)) indices.push(offset + drawn);
    offset += parts.position.count;
    yield;
  }
  const welded: CasterArrays = yield* weldWork({ positions, joints, weights, indices: new Uint32Array(indices) });
  yield;
  const merged: Geometry = new Geometry();
  merged.setAttribute('position', new BufferAttribute(welded.positions, 3));
  merged.setAttribute('skinIndex', new BufferAttribute(Float32Array.from(welded.joints), SHADOW_CASTER.jointsPerVertex));
  merged.setAttribute('skinWeight', new BufferAttribute(welded.weights, SHADOW_CASTER.jointsPerVertex));
  merged.setIndex(new BufferAttribute(simplifiedIndex(welded.indices, welded.positions, limit), 1));
  yield;
  merged.computeBoundingSphere();
  return merged;
}

let unseen: ShaderMaterial | null = null;

export function unseenMaterial(): ShaderMaterial {
  unseen ??= new ShaderMaterial({ vertexShader: SHADOW_CASTER.offScreen, fragmentShader: SHADOW_CASTER.noColour, colorWrite: false, depthWrite: false, depthTest: false, side: DoubleSide });
  return unseen;
}

let depth: MeshDepthMaterial | null = null;

export function casterDepth(): MeshDepthMaterial {
  depth ??= new MeshDepthMaterial();
  return depth;
}

export function isShadowCaster(object: { readonly userData: Record<string, unknown> }): boolean {
  return object.userData[SHADOW_CASTER.mark] === true;
}

export function drawWhole(geometry: BufferGeometry): void {
  geometry.setDrawRange(0, Infinity);
}

export function drawNothing(geometry: BufferGeometry): void {
  geometry.setDrawRange(0, SHADOW_CASTER.drawNothing);
}

export function createShadowCaster(anchor: SkinnedMesh): SkinnedMesh {
  const caster: SkinnedMesh = new SkinnedMesh(new Geometry(), unseenMaterial());
  caster.name = SHADOW_CASTER.mark;
  caster.userData[SHADOW_CASTER.mark] = true;
  caster.castShadow = true;
  caster.customDepthMaterial = casterDepth();
  caster.receiveShadow = false;
  caster.raycast = (): void => undefined;
  caster.onBeforeShadow = (): void => drawWhole(caster.geometry);
  caster.onBeforeRender = (): void => drawNothing(caster.geometry);
  caster.position.copy(anchor.position);
  caster.quaternion.copy(anchor.quaternion);
  caster.scale.copy(anchor.scale);
  caster.bind(anchor.skeleton, anchor.bindMatrix);
  caster.frustumCulled = false;
  const bounds: unknown = anchor.boundingSphere;
  if (bounds instanceof Sphere) caster.boundingSphere = bounds.clone();
  return caster;
}

export function fitCaster(caster: SkinnedMesh, geometry: BufferGeometry): void {
  caster.geometry = geometry;
  const bounds: Sphere | null = geometry.boundingSphere;
  caster.frustumCulled = bounds !== null && bounds.radius > 0;
  if (bounds === null) return;
  caster.boundingSphere = bounds.clone();
  caster.boundingSphere.radius *= SHADOW_CASTER.boundsPadding;
}

export interface CasterCache {
  has(key: string): boolean;
  take(key: string, build: () => BufferGeometry): BufferGeometry;
  leave(key: string): void;
  readonly size: number;
}

interface SharedCaster {
  readonly geometry: BufferGeometry;
  users: number;
}

export function createCasterCache(idleKept: number = SHADOW_CASTER.idleKept): CasterCache {
  const made: Map<string, SharedCaster> = new Map<string, SharedCaster>();
  const idle: string[] = [];
  const forget = (key: string): void => {
    const at: number = idle.indexOf(key);
    if (at >= 0) idle.splice(at, 1);
  };
  return {
    has(key: string): boolean {
      return made.has(key);
    },
    take(key: string, build: () => BufferGeometry): BufferGeometry {
      const found: SharedCaster = made.get(key) ?? { geometry: build(), users: 0 };
      made.set(key, found);
      found.users += 1;
      forget(key);
      return found.geometry;
    },
    leave(key: string): void {
      const found: SharedCaster | undefined = made.get(key);
      if (found === undefined) return;
      found.users = Math.max(0, found.users - 1);
      if (found.users > 0) return;
      forget(key);
      idle.push(key);
      while (idle.length > idleKept) {
        const oldest: string | undefined = idle.shift();
        const gone: SharedCaster | undefined = oldest === undefined ? undefined : made.get(oldest);
        if (oldest === undefined || gone === undefined) continue;
        gone.geometry.dispose();
        made.delete(oldest);
      }
    },
    get size(): number {
      return made.size;
    },
  };
}

export function shownWithin(object: Object3D, top: Object3D): boolean {
  for (let node: Object3D | null = object; node !== null && node !== top; node = node.parent) if (!node.visible) return false;
  return true;
}

const casters: WeakMap<object, CasterCache> = new WeakMap<object, CasterCache>();

export function castersOf(rig: object): CasterCache {
  const found: CasterCache = casters.get(rig) ?? createCasterCache();
  casters.set(rig, found);
  return found;
}
