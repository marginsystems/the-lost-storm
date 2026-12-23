import type { Accessor, Buffer as GltfBuffer, Document, Material, Primitive, Skin } from '@gltf-transform/core';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import type { Vector3 } from 'three';

const WORN = {
  nearest: 4,
  cell: 0.02,
  furthestCell: 6,
  influences: 4,
} as const;

export type Shares = ReadonlyMap<string, number>;

export interface WornPoint {
  readonly at: Vector3;
  readonly shares: Shares;
}

export interface Skinned {
  readonly material: string;
  readonly positions: number[];
  readonly normals: number[];
  readonly uvs: number[];
  readonly indices: number[];
  readonly joints: number[];
  readonly weights: number[];
}

function cellOf(at: Vector3): readonly [number, number, number] {
  return [Math.floor(at.x / WORN.cell), Math.floor(at.y / WORN.cell), Math.floor(at.z / WORN.cell)];
}

export function wornShares(points: readonly WornPoint[]): (at: Vector3) => Shares {
  const cells: Map<string, WornPoint[]> = new Map<string, WornPoint[]>();
  for (const point of points) {
    const key: string = cellOf(point.at).join();
    const cell: WornPoint[] = cells.get(key) ?? [];
    cells.set(key, cell);
    cell.push(point);
  }
  const around = (at: Vector3, reach: number): readonly WornPoint[] => {
    const [x, y, z] = cellOf(at);
    const found: WornPoint[] = [];
    for (let i: number = -reach; i <= reach; i += 1) for (let j: number = -reach; j <= reach; j += 1) for (let k: number = -reach; k <= reach; k += 1) found.push(...(cells.get([x + i, y + j, z + k].join()) ?? []));
    return found;
  };
  return (at: Vector3): Shares => {
    let near: readonly WornPoint[] = [];
    for (let reach: number = 1; reach <= WORN.furthestCell && near.length < WORN.nearest; reach += 1) near = around(at, reach);
    if (near.length === 0) throw new Error(`Nothing worn near ${at.toArray().map((value: number): string => value.toFixed(3)).join(', ')}`);
    const closest: readonly WornPoint[] = near.toSorted((first: WornPoint, second: WornPoint): number => first.at.distanceToSquared(at) - second.at.distanceToSquared(at)).slice(0, WORN.nearest);
    const blended: Map<string, number> = new Map<string, number>();
    let total: number = 0;
    for (const point of closest) {
      const pull: number = 1 / (point.at.distanceTo(at) + 1e-4);
      total += pull;
      for (const [joint, share] of point.shares) blended.set(joint, (blended.get(joint) ?? 0) + share * pull);
    }
    return new Map<string, number>([...blended].map(([joint, share]: readonly [string, number]): [string, number] => [joint, share / total]));
  };
}

export function strongest(shares: Shares): readonly (readonly [string, number])[] {
  const kept: (readonly [string, number])[] = [...shares].filter(([, share]: readonly [string, number]): boolean => share > 1e-4)
    .toSorted((first: readonly [string, number], second: readonly [string, number]): number => second[1] - first[1]).slice(0, WORN.influences);
  const total: number = kept.reduce((sum: number, [, share]: readonly [string, number]): number => sum + share, 0);
  if (total <= 0) throw new Error('A worn vertex has no joint');
  return kept.map(([joint, share]: readonly [string, number]): readonly [string, number] => [joint, share / total]);
}

export function primitiveOf(document: Document, buffer: GltfBuffer, part: Skinned, material: Material): Primitive {
  const accessor = (array: Float32Array | Uint16Array, type: 'SCALAR' | 'VEC2' | 'VEC3' | 'VEC4'): Accessor => document.createAccessor().setArray(array).setType(type).setBuffer(buffer);
  return document.createPrimitive().setMaterial(material)
    .setAttribute('POSITION', accessor(new Float32Array(part.positions), 'VEC3'))
    .setAttribute('NORMAL', accessor(new Float32Array(part.normals), 'VEC3'))
    .setAttribute('TEXCOORD_0', accessor(new Float32Array(part.uvs), 'VEC2'))
    .setAttribute('JOINTS_0', accessor(new Uint16Array(part.joints), 'VEC4'))
    .setAttribute('WEIGHTS_0', accessor(new Float32Array(part.weights), 'VEC4'))
    .setIndices(accessor(new Uint16Array(part.indices), 'SCALAR'));
}

export function bareSkeleton(document: Document): Skin {
  const root = document.getRoot();
  for (const clip of root.listAnimations()) {
    for (const sampler of clip.listSamplers()) {
      sampler.getInput()?.dispose();
      sampler.getOutput()?.dispose();
      sampler.dispose();
    }
    for (const channel of clip.listChannels()) channel.dispose();
    clip.dispose();
  }
  for (const node of root.listNodes()) if (node.getMesh() !== null) node.dispose();
  for (const mesh of root.listMeshes()) mesh.dispose();
  for (const material of root.listMaterials()) material.dispose();
  for (const texture of root.listTextures()) texture.dispose();
  const [skin] = root.listSkins();
  if (skin === undefined) throw new Error('Missing skin');
  return skin;
}

export function compress(document: Document): void {
  document.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
}
