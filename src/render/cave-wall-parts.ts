import type { Material } from 'three';
import { BufferGeometry, Mesh, Sphere, Vector3 } from 'three';

export const WALL_PARTS = { bodyOrder: -1, whole: 1 } as const;

export type WallPart = 'body' | 'foot';

export interface WallSplit {
  readonly indices: number[];
  readonly body: number;
}

export interface WallLists {
  readonly indices: number[];
  readonly body: number;
  readonly foot: number;
  readonly shadowFrom: number;
  readonly shadow: number;
}

export interface WallLooks {
  readonly body: Material;
  readonly foot: Material;
}

export function bodyFirst(indices: readonly number[], covers: readonly number[]): WallSplit {
  const body: number[] = [];
  const foot: number[] = [];
  for (let at: number = 0; at < indices.length; at += 3) {
    const triangle: readonly number[] = indices.slice(at, at + 3);
    const broken: boolean = triangle.some((vertex: number): boolean => (covers[vertex] ?? WALL_PARTS.whole) < WALL_PARTS.whole);
    (broken ? foot : body).push(...triangle);
  }
  return { indices: [...body, ...foot], body: body.length };
}

export function withShadow(split: WallSplit, shadow: Uint32Array | null): WallLists {
  const whole: number = split.indices.length;
  const parts = { body: split.body, foot: whole - split.body };
  if (shadow === null) return { ...parts, indices: split.indices, shadowFrom: 0, shadow: whole };
  return { ...parts, indices: [...split.indices, ...shadow], shadowFrom: whole, shadow: shadow.length };
}

function footSphere(geometry: BufferGeometry, lists: WallLists): Sphere {
  const position = geometry.getAttribute('position');
  const points: Vector3[] = [...new Set<number>(lists.indices.slice(lists.body, lists.body + lists.foot))].map((vertex: number): Vector3 => new Vector3().fromBufferAttribute(position, vertex));
  return new Sphere().setFromPoints(points);
}

function footGeometry(geometry: BufferGeometry, lists: WallLists): BufferGeometry {
  const foot: BufferGeometry = new BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes)) foot.setAttribute(name, attribute);
  foot.setIndex(geometry.index);
  foot.setDrawRange(lists.body, lists.foot);
  foot.boundingSphere = footSphere(geometry, lists);
  return foot;
}

function still(mesh: Mesh): Mesh {
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  return mesh;
}

export function wallPartMeshes(geometry: BufferGeometry, lists: WallLists, looks: WallLooks): readonly Mesh[] {
  const body: Mesh = still(new Mesh(geometry, looks.body));
  body.castShadow = true;
  body.renderOrder = WALL_PARTS.bodyOrder;
  geometry.setDrawRange(0, lists.body);
  body.onBeforeShadow = (): void => geometry.setDrawRange(lists.shadowFrom, lists.shadow);
  body.onAfterShadow = (): void => geometry.setDrawRange(0, lists.body);
  return lists.foot === 0 ? [body] : [body, still(new Mesh(footGeometry(geometry, lists), looks.foot))];
}
