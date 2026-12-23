import { type BufferAttribute, type BufferGeometry, type InterleavedBufferAttribute, Matrix4, type Object3D, type SkinnedMesh, Vector3 } from 'three';
import { skinnedMeshes } from './wearables.ts';

export const BODY_HULL = { mostly: 0.5, girth: 1.6, middle: 0.5, beside: 0.7, behind: 0.6 } as const;

export interface JointHull {
  readonly all: readonly Vector3[];
  readonly beside: readonly Vector3[];
  readonly flesh: readonly Vector3[];
}

type Attribute = BufferAttribute | InterleavedBufferAttribute;

const SKINNED: readonly string[] = ['position', 'skinIndex', 'skinWeight'];
const EMPTY: JointHull = { all: [], beside: [], flesh: [] };
const STEPS: readonly number[] = [-1, 0, 1];
const TOWARDS: readonly Vector3[] = STEPS.flatMap((x: number): Vector3[] => STEPS.flatMap((y: number): Vector3[] => STEPS.map((z: number): Vector3 => new Vector3(x, y, z))))
  .filter((way: Vector3): boolean => way.lengthSq() === 1 || way.lengthSq() === 3)
  .map((way: Vector3): Vector3 => way.normalize());

const HULLS: WeakMap<BufferGeometry, Map<string, JointHull>> = new WeakMap<BufferGeometry, Map<string, JointHull>>();

function outermost(points: readonly Vector3[]): Vector3[] {
  const found: Set<Vector3> = new Set<Vector3>();
  for (const way of TOWARDS) {
    let far: Vector3 | null = null;
    let most: number = -Infinity;
    for (const point of points) {
      const along: number = point.dot(way);
      if (along <= most) continue;
      most = along;
      far = point;
    }
    if (far !== null) found.add(far);
  }
  return [...found];
}

function mainJoint(joints: Attribute, weights: Attribute, index: number): number | null {
  for (let slot: number = 0; slot < weights.itemSize; slot++) if (weights.getComponent(index, slot) >= BODY_HULL.mostly) return joints.getComponent(index, slot);
  return null;
}

function pointsByJoint(meshes: readonly SkinnedMesh[]): ReadonlyMap<string, readonly Vector3[]> {
  const found: Map<string, Vector3[]> = new Map<string, Vector3[]>();
  for (const mesh of meshes) {
    if (!SKINNED.every((name: string): boolean => mesh.geometry.hasAttribute(name))) continue;
    const position: Attribute = mesh.geometry.getAttribute('position');
    const joints: Attribute = mesh.geometry.getAttribute('skinIndex');
    const weights: Attribute = mesh.geometry.getAttribute('skinWeight');
    const intoJoint: readonly Matrix4[] = mesh.skeleton.boneInverses.map((inverse: Matrix4): Matrix4 => new Matrix4().multiplyMatrices(inverse, mesh.bindMatrix));
    for (let index: number = 0; index < position.count; index++) {
      const joint: number | null = mainJoint(joints, weights, index);
      const name: string | undefined = joint === null ? undefined : mesh.skeleton.bones[joint]?.name;
      const into: Matrix4 | undefined = joint === null ? undefined : intoJoint[joint];
      if (name === undefined || into === undefined) continue;
      const list: Vector3[] = found.get(name) ?? [];
      list.push(new Vector3().fromBufferAttribute(position, index).applyMatrix4(into));
      found.set(name, list);
    }
  }
  return found;
}

function withinGirth(points: readonly Vector3[], along: Vector3 | null): readonly Vector3[] {
  const girthOf = (point: Vector3): number => Math.sqrt(Math.max(0, point.lengthSq() - (along === null ? 0 : point.dot(along) ** 2)));
  const girths: readonly number[] = points.map(girthOf).toSorted((a: number, b: number): number => a - b);
  const most: number = (girths[Math.floor(girths.length * BODY_HULL.middle)] ?? 0) * BODY_HULL.girth;
  return points.filter((point: Vector3): boolean => girthOf(point) <= most && (along === null || point.dot(along) >= -most * BODY_HULL.behind));
}

function hullOf(points: readonly Vector3[], next: Object3D | undefined): JointHull {
  if (points.length === 0) return EMPTY;
  const along: Vector3 | null = next === undefined ? null : next.position.clone().normalize();
  const flesh: readonly Vector3[] = withinGirth(points, along);
  const beside: readonly Vector3[] = along === null ? [] : flesh.filter((point: Vector3): boolean => point.dot(along) < point.length() * BODY_HULL.beside);
  return { all: outermost(points), flesh: outermost(flesh), beside: outermost(beside) };
}

export function bodyHull(root: Object3D): (joint: Object3D, next?: Object3D) => JointHull {
  const meshes: readonly SkinnedMesh[] = skinnedMeshes(root);
  const geometry: BufferGeometry | undefined = meshes[0]?.geometry;
  if (geometry === undefined) return (): JointHull => EMPTY;
  const known: Map<string, JointHull> = HULLS.get(geometry) ?? new Map<string, JointHull>();
  HULLS.set(geometry, known);
  let read: ReadonlyMap<string, readonly Vector3[]> | null = null;
  return (joint: Object3D, next?: Object3D): JointHull => {
    const ready: JointHull | undefined = known.get(joint.name);
    if (ready !== undefined) return ready;
    read ??= pointsByJoint(meshes);
    const hull: JointHull = hullOf(read.get(joint.name) ?? [], next);
    known.set(joint.name, hull);
    return hull;
  };
}
