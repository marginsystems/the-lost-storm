import type { BufferAttribute, BufferGeometry, InterleavedBufferAttribute, Material, Plane } from 'three';
import { Box3, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, Sphere, Vector3 } from 'three';
import { shadowReaches } from './seen-shadows.ts';

export const SEEN_INSTANCES = { leastMirrored: 0.35 } as const;

export interface MirrorSight {
  readonly level: number;
  readonly unseen: number;
}

export interface InstanceSight {
  readonly view: readonly Plane[];
  readonly shade: readonly Plane[] | null;
  readonly along: Vector3;
  readonly ahead: Vector3;
  readonly mirror?: MirrorSight | undefined;
}

interface Place {
  readonly matrix: Matrix4;
  readonly reach: Sphere;
  readonly top: number;
  readonly depth: number;
}

interface Patch {
  readonly reach: Sphere;
  readonly depth: number;
  readonly places: readonly Place[];
}

interface PatchRange {
  readonly reach: Sphere;
  readonly from: number;
  readonly to: number;
}

const MATRIX: number = 16;
const SPHERE: number = 4;
const UNMOVED: Vector3 = new Vector3();
const reached: Sphere = new Sphere();
const reflected: Sphere = new Sphere();
const bounds: Box3 = new Box3();

function overWater({ center, radius }: Sphere, level: number): Sphere {
  reflected.center.set(center.x, 2 * level - center.y, center.z);
  reflected.radius = radius;
  return reflected;
}

export function sightReaches(reach: Sphere, { view, shade, along, mirror }: InstanceSight): boolean {
  return shadowReaches(reach, UNMOVED, view) || (mirror !== undefined && shadowReaches(overWater(reach, mirror.level), UNMOVED, view)) || (shade !== null && shadowReaches(reach, along, shade));
}

function soleMaterial({ material }: InstancedMesh): Material | null {
  return Array.isArray(material) ? null : material;
}

function perInstance(geometry: BufferGeometry): boolean {
  return Object.values(geometry.attributes).some((attribute: BufferAttribute | InterleavedBufferAttribute): boolean => attribute instanceof InstancedBufferAttribute);
}

export function joinsAlike(mesh: InstancedMesh): boolean {
  const material: Material | null = soleMaterial(mesh);
  return material !== null && mesh.count > 0 && mesh.visible && mesh.frustumCulled && mesh.children.length === 0 && mesh.instanceColor === null && mesh.morphTexture === null && mesh.instanceMatrix.usage !== DynamicDrawUsage && !perInstance(mesh.geometry);
}

export function lookKey(mesh: InstancedMesh): string {
  return [mesh.geometry.uuid, soleMaterial(mesh)?.uuid ?? mesh.uuid, String(mesh.castShadow), String(mesh.receiveShadow), String(mesh.renderOrder), String(mesh.layers.mask)].join('#');
}

function shapeReach(geometry: BufferGeometry): Sphere {
  if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
  return geometry.boundingSphere ?? new Sphere(new Vector3(), Infinity);
}

function shapeBox(geometry: BufferGeometry): Box3 {
  if (geometry.boundingBox === null) geometry.computeBoundingBox();
  return geometry.boundingBox ?? new Box3();
}

function nearestFirst(a: { readonly depth: number }, b: { readonly depth: number }): number {
  return a.depth - b.depth;
}

function patchOf(source: InstancedMesh, ahead: Vector3): Patch {
  const shape: Sphere = shapeReach(source.geometry);
  const box: Box3 = shapeBox(source.geometry);
  const reach: Sphere = new Sphere();
  const places: Place[] = Array.from({ length: source.count }, (_: unknown, index: number): Place => {
    const matrix: Matrix4 = new Matrix4();
    source.getMatrixAt(index, matrix);
    matrix.premultiply(source.matrixWorld);
    const own: Sphere = shape.clone().applyMatrix4(matrix);
    reach.union(own);
    return { matrix, reach: own, top: bounds.copy(box).applyMatrix4(matrix).max.y, depth: own.center.dot(ahead) };
  });
  return { reach, depth: reach.center.dot(ahead), places: places.toSorted(nearestFirst) };
}

export class SeenInstances extends InstancedMesh {
  private readonly sources: InstancedMesh[] = [];
  private patches: readonly PatchRange[] = [];
  private places: Float32Array = new Float32Array(0);
  private reaches: Float32Array = new Float32Array(0);
  private tops: Float32Array = new Float32Array(0);
  private readonly seenBy: number;
  private slots: Int32Array = new Int32Array(0);
  private stale: boolean = true;

  constructor(first: InstancedMesh) {
    super(first.geometry, first.material, first.count);
    this.name = first.name;
    this.castShadow = first.castShadow;
    this.receiveShadow = first.receiveShadow;
    this.renderOrder = first.renderOrder;
    this.seenBy = first.layers.mask;
    this.layers.mask = this.seenBy;
    this.frustumCulled = false;
    this.instanceMatrix.copy(first.instanceMatrix);
    this.gather(first);
  }

  gather(source: InstancedMesh): void {
    this.sources.push(source);
    this.stale = true;
  }

  narrow(sight: InstanceSight): void {
    if (this.stale) this.settle(sight.ahead);
    const own: InstanceSight = this.castShadow ? sight : { ...sight, shade: null };
    let found: number = 0;
    let firstMoved: number = -1;
    let lastMoved: number = -1;
    let tallest: number = -Infinity;
    for (const { reach, from, to } of this.patches) {
      if (!sightReaches(reach, own)) continue;
      for (let place: number = from; place < to; place += 1) {
        if (to - from > 1 && !sightReaches(this.reachAt(place), own)) continue;
        if (this.slots[found] !== place) {
          this.fill(found, place);
          if (firstMoved < 0) firstMoved = found;
          lastMoved = found;
        }
        tallest = Math.max(tallest, this.tops[place] ?? Infinity);
        found += 1;
      }
    }
    this.count = found;
    this.visible = found > 0;
    if (sight.mirror === undefined || own.shade !== null || tallest - sight.mirror.level >= SEEN_INSTANCES.leastMirrored) this.layers.mask = this.seenBy;
    else this.layers.set(sight.mirror.unseen);
    if (firstMoved >= 0) this.send(firstMoved * MATRIX, (lastMoved + 1) * MATRIX);
  }

  widen(): void {
    this.visible = true;
    this.layers.mask = this.seenBy;
    this.count = Math.max(1, this.count);
  }

  private reachAt(place: number): Sphere {
    reached.center.fromArray(this.reaches, place * SPHERE);
    reached.radius = this.reaches[place * SPHERE + 3] ?? Infinity;
    return reached;
  }

  private fill(slot: number, place: number): void {
    const into = this.instanceMatrix.array;
    this.slots[slot] = place;
    for (let index: number = 0; index < MATRIX; index += 1) into[slot * MATRIX + index] = this.places[place * MATRIX + index] ?? 0;
  }

  private send(from: number, to: number): void {
    const waiting: { start: number; count: number } | undefined = this.instanceMatrix.updateRanges[0];
    if (waiting === undefined) this.instanceMatrix.addUpdateRange(from, to - from);
    else {
      const end: number = Math.max(waiting.start + waiting.count, to);
      waiting.start = Math.min(waiting.start, from);
      waiting.count = end - waiting.start;
    }
    this.instanceMatrix.needsUpdate = true;
  }

  private settle(ahead: Vector3): void {
    const toward: Vector3 = soleMaterial(this)?.transparent === true ? ahead.clone().negate() : ahead;
    const patches: readonly Patch[] = this.sources.map((source: InstancedMesh): Patch => patchOf(source, toward)).toSorted(nearestFirst);
    const total: number = patches.reduce((sum: number, patch: Patch): number => sum + patch.places.length, 0);
    const whole: Sphere = new Sphere();
    const ranges: PatchRange[] = [];
    this.places = new Float32Array(total * MATRIX);
    this.reaches = new Float32Array(total * SPHERE);
    this.tops = new Float32Array(total);
    this.slots = Int32Array.from({ length: total }, (_: unknown, index: number): number => index);
    let next: number = 0;
    for (const { reach, places } of patches) {
      ranges.push({ reach, from: next, to: next + places.length });
      whole.union(reach);
      for (const place of places) {
        place.matrix.toArray(this.places, next * MATRIX);
        place.reach.center.toArray(this.reaches, next * SPHERE);
        this.reaches[next * SPHERE + 3] = place.reach.radius;
        this.tops[next] = place.top;
        next += 1;
      }
    }
    this.patches = ranges;
    this.dispose();
    this.instanceMatrix = new InstancedBufferAttribute(this.places.slice(), MATRIX);
    this.instanceMatrix.setUsage(DynamicDrawUsage);
    this.boundingSphere = whole;
    this.stale = false;
  }
}
