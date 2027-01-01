import type { Object3D } from 'three';
import { BufferAttribute, BufferGeometry, Mesh, Quaternion, Vector3 } from 'three';
import type { TurnGate } from './paced-work.ts';
import { eachInTurn } from './paced-work.ts';

export type BoxAxis = 'x' | 'y' | 'z';

const BOX_AXES: readonly BoxAxis[] = ['x', 'y', 'z'];

export function facingAxis(normal: Vector3): BoxAxis {
  const x: number = Math.abs(normal.x);
  const y: number = Math.abs(normal.y);
  const z: number = Math.abs(normal.z);
  if (x >= y && x >= z) return 'x';
  return y >= z ? 'y' : 'z';
}

export function boxUv(point: Vector3, axis: BoxAxis): readonly [number, number] {
  let uv: readonly [number, number];
  switch (axis) {
    case 'x':
      uv = [point.z, point.y];
      break;
    case 'y':
      uv = [point.x, point.z];
      break;
    case 'z':
      uv = [point.x, point.y];
      break;
  }
  return uv;
}

function lacksUvs(geometry: BufferGeometry): boolean {
  return geometry.hasAttribute('position') && !geometry.hasAttribute('uv');
}

interface CornerPlan {
  readonly sources: number[];
  readonly triangles: number[];
  readonly uvs: number[];
}

type Triangle = readonly [number, number, number];

function planCorners(geometry: BufferGeometry, scale: Vector3): CornerPlan {
  const position = geometry.getAttribute('position');
  const index: BufferAttribute | null = geometry.index;
  const total: number = index === null ? position.count : index.count;
  const plan: CornerPlan = { sources: [], triangles: [], uvs: [] };
  const copies: Map<number, number> = new Map<number, number>();
  const corners: readonly [Vector3, Vector3, Vector3] = [new Vector3(), new Vector3(), new Vector3()];
  const along: Vector3 = new Vector3();
  const across: Vector3 = new Vector3();
  for (let first: number = 0; first + 2 < total; first += 3) {
    const vertices: Triangle = index === null ? [first, first + 1, first + 2] : [index.getX(first), index.getX(first + 1), index.getX(first + 2)];
    vertices.forEach((vertex: number, offset: number): void => {
      corners[offset]?.fromBufferAttribute(position, vertex).multiply(scale);
    });
    along.subVectors(corners[1], corners[0]);
    across.subVectors(corners[2], corners[0]);
    const axis: BoxAxis = facingAxis(along.cross(across));
    vertices.forEach((vertex: number, offset: number): void => {
      const corner: Vector3 | undefined = corners[offset];
      if (corner === undefined) return;
      const key: number = vertex * BOX_AXES.length + BOX_AXES.indexOf(axis);
      const known: number | undefined = copies.get(key);
      if (known !== undefined) {
        plan.triangles.push(known);
        return;
      }
      copies.set(key, plan.sources.length);
      plan.triangles.push(plan.sources.length);
      plan.sources.push(vertex);
      plan.uvs.push(...boxUv(corner, axis));
    });
  }
  return plan;
}

function gathered(geometry: BufferGeometry, sources: number[]): BufferGeometry {
  const picked: BufferGeometry = new BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes)) picked.setAttribute(name, attribute);
  picked.morphAttributes = geometry.morphAttributes;
  picked.morphTargetsRelative = geometry.morphTargetsRelative;
  for (const run of geometry.groups) picked.addGroup(run.start, run.count, run.materialIndex);
  picked.setIndex(sources);
  return picked.toNonIndexed();
}

export function withBoxUvs(geometry: BufferGeometry, scale: Vector3): BufferGeometry {
  if (!lacksUvs(geometry)) return geometry;
  const plan: CornerPlan = planCorners(geometry, scale);
  const shared: boolean = geometry.index !== null;
  const made: BufferGeometry = shared ? gathered(geometry, plan.sources) : geometry;
  if (shared) made.setIndex(plan.triangles);
  made.setAttribute('uv', new BufferAttribute(new Float32Array(plan.uvs), 2));
  return made;
}

function isGeometry(value: unknown): value is BufferGeometry {
  return value instanceof BufferGeometry;
}

function isMesh(object: Object3D): object is Mesh {
  return object instanceof Mesh && isGeometry(object.geometry);
}

function meshesLackingUvs(root: Object3D): Mesh[] {
  const found: Mesh[] = [];
  root.traverse((object: Object3D): void => {
    if (isMesh(object) && lacksUvs(object.geometry)) found.push(object);
  });
  return found;
}

function projectMesh(mesh: Mesh): void {
  const scale: Vector3 = new Vector3();
  mesh.matrixWorld.decompose(new Vector3(), new Quaternion(), scale);
  mesh.geometry = withBoxUvs(mesh.geometry, scale);
}

export async function addBoxUvs(root: Object3D, gate: TurnGate): Promise<void> {
  root.updateMatrixWorld(true);
  await eachInTurn(meshesLackingUvs(root), gate, projectMesh);
}
