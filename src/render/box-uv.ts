import type { Object3D } from 'three';
import { BufferAttribute, BufferGeometry, Mesh, Quaternion, Vector3 } from 'three';
import type { TurnGate } from './paced-work.ts';
import { eachInTurn } from './paced-work.ts';

export type BoxAxis = 'x' | 'y' | 'z';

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

export function withBoxUvs(geometry: BufferGeometry, scale: Vector3): BufferGeometry {
  if (!lacksUvs(geometry)) return geometry;
  const flat: BufferGeometry = geometry.index === null ? geometry : geometry.toNonIndexed();
  const position = flat.getAttribute('position');
  const uvs: Float32Array = new Float32Array(position.count * 2);
  const corners: [Vector3, Vector3, Vector3] = [new Vector3(), new Vector3(), new Vector3()];
  const along: Vector3 = new Vector3();
  const across: Vector3 = new Vector3();
  for (let first: number = 0; first + 2 < position.count; first += 3) {
    corners.forEach((corner: Vector3, offset: number): void => {
      corner.fromBufferAttribute(position, first + offset).multiply(scale);
    });
    along.subVectors(corners[1], corners[0]);
    across.subVectors(corners[2], corners[0]);
    const axis: BoxAxis = facingAxis(along.cross(across));
    corners.forEach((corner: Vector3, offset: number): void => {
      const [u, v] = boxUv(corner, axis);
      uvs[(first + offset) * 2] = u;
      uvs[(first + offset) * 2 + 1] = v;
    });
  }
  flat.setAttribute('uv', new BufferAttribute(uvs, 2));
  return flat;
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
