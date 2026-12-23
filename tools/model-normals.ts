import type { Accessor, Document, Primitive } from '@gltf-transform/core';
import { Primitive as PrimitiveKind } from '@gltf-transform/core';
import { Vector3 } from 'three';

const NORMALS = { semantic: 'NORMAL', corners: 3, size: 3, facing: [0, 1, 0] } as const;

function cornersOf(primitive: Primitive, position: Accessor): number[] {
  const indices: Accessor | null = primitive.getIndices();
  const count: number = indices === null ? position.getCount() : indices.getCount();
  return Array.from({ length: count }, (_: unknown, corner: number): number => (indices === null ? corner : indices.getScalar(corner)));
}

export function vertexNormals(position: Accessor, corners: readonly number[]): Float32Array<ArrayBuffer> {
  const points: Vector3[] = Array.from({ length: position.getCount() }, (_: unknown, vertex: number): Vector3 => new Vector3().fromArray(position.getElement(vertex, [])));
  const sums: Vector3[] = points.map((): Vector3 => new Vector3());
  for (let at: number = 0; at + NORMALS.corners <= corners.length; at += NORMALS.corners) {
    const face: readonly number[] = corners.slice(at, at + NORMALS.corners);
    const [a, b, c]: readonly (Vector3 | undefined)[] = face.map((vertex: number): Vector3 | undefined => points[vertex]);
    if (a === undefined || b === undefined || c === undefined) continue;
    const facing: Vector3 = b.clone().sub(a).cross(c.clone().sub(a));
    for (const vertex of face) sums[vertex]?.add(facing);
  }
  const normals: Float32Array<ArrayBuffer> = new Float32Array(sums.length * NORMALS.size);
  sums.forEach((sum: Vector3, vertex: number): void => {
    const facing: Vector3 = sum.lengthSq() > 0 ? sum.normalize() : sum.fromArray(NORMALS.facing);
    facing.toArray(normals, vertex * NORMALS.size);
  });
  return normals;
}

export function addMissingNormals(document: Document): number {
  let added: number = 0;
  for (const mesh of document.getRoot().listMeshes()) {
    for (const primitive of mesh.listPrimitives()) {
      const position: Accessor | null = primitive.getAttribute('POSITION');
      if (position === null || primitive.getAttribute(NORMALS.semantic) !== null || primitive.getMode() !== PrimitiveKind.Mode.TRIANGLES) continue;
      const normals: Accessor = document.createAccessor().setType('VEC3').setBuffer(position.getBuffer()).setArray(vertexNormals(position, cornersOf(primitive, position)));
      primitive.setAttribute(NORMALS.semantic, normals);
      added += 1;
    }
  }
  return added;
}
