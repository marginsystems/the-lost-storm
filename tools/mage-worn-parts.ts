import type { Accessor, Buffer as GltfBuffer, Document, Material, Node, Primitive, Skin } from '@gltf-transform/core';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { Matrix4, Triangle, Vector3 } from 'three';
import { addVertex, emptyPart, smooth, type ClothPart, type Soup } from './mage-cloth-shape.ts';

const WORN = {
  cell: 0.02,
  furthestCell: 6,
  span: 1024,
  influences: 4,
} as const;

const FINE = { position: 2 ** 14, normal: 2 ** 7, uv: 2 ** 10, weight: 2 ** 8, byte: 2 ** 8 - 1 } as const;

export type Shares = ReadonlyMap<string, number>;

export type Values = Float32Array | Uint32Array | Uint16Array | Int16Array | Uint8Array | Int8Array;

export interface WornPoint {
  readonly at: Vector3;
  readonly shares: Shares;
}

export type WornFace = readonly [WornPoint, WornPoint, WornPoint];

export interface WornSpot {
  readonly shares: Shares;
  readonly far: number;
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

export interface Garment {
  readonly part: ClothPart;
  readonly points: readonly WornPoint[];
  readonly material: Material;
}

export function required<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new Error(`Missing ${what}`);
  return value;
}

function cellOf(at: Vector3): readonly [number, number, number] {
  return [Math.floor(at.x / WORN.cell), Math.floor(at.y / WORN.cell), Math.floor(at.z / WORN.cell)];
}

function keyOf(x: number, y: number, z: number): number {
  const half: number = WORN.span / 2;
  return ((x + half) * WORN.span + y + half) * WORN.span + z + half;
}

export function wornNear(faces: readonly WornFace[]): (at: Vector3) => WornSpot {
  const cells: Map<number, WornFace[]> = new Map<number, WornFace[]>();
  for (const face of faces) {
    const low: readonly number[] = cellOf(face[0].at.clone().min(face[1].at).min(face[2].at));
    const high: readonly number[] = cellOf(face[0].at.clone().max(face[1].at).max(face[2].at));
    for (let x: number = low[0] ?? 0; x <= (high[0] ?? 0); x += 1) {
      for (let y: number = low[1] ?? 0; y <= (high[1] ?? 0); y += 1) {
        for (let z: number = low[2] ?? 0; z <= (high[2] ?? 0); z += 1) {
          const key: number = keyOf(x, y, z);
          const cell: WornFace[] = cells.get(key) ?? [];
          cells.set(key, cell);
          cell.push(face);
        }
      }
    }
  }
  const triangle: Triangle = new Triangle();
  const spot: Vector3 = new Vector3();
  return (at: Vector3): WornSpot => {
    const [x, y, z] = cellOf(at);
    let best: { readonly face: WornFace; readonly on: Vector3; readonly far: number } | null = null;
    for (let reach: number = 1; reach <= WORN.furthestCell && (best === null || best.far > (reach - 1) * WORN.cell); reach += 1) {
      const near: Set<WornFace> = new Set<WornFace>();
      for (let i: number = -reach; i <= reach; i += 1) for (let j: number = -reach; j <= reach; j += 1) for (let k: number = -reach; k <= reach; k += 1) {
        if (reach > 1 && Math.max(Math.abs(i), Math.abs(j), Math.abs(k)) < reach) continue;
        for (const face of cells.get(keyOf(x + i, y + j, z + k)) ?? []) near.add(face);
      }
      for (const face of near) {
        const far: number = triangle.set(face[0].at, face[1].at, face[2].at).closestPointToPoint(at, spot).distanceTo(at);
        if (best === null || far < best.far) best = { face, on: spot.clone(), far };
      }
    }
    if (best === null) throw new Error(`Nothing worn near ${at.toArray().map((value: number): string => value.toFixed(3)).join(', ')}`);
    const parts: Vector3 = new Vector3();
    triangle.set(best.face[0].at, best.face[1].at, best.face[2].at).getBarycoord(best.on, parts);
    const pull: Map<string, number> = new Map<string, number>();
    for (const [corner, part] of parts.toArray().entries()) for (const [joint, share] of best.face[corner]?.shares ?? []) pull.set(joint, (pull.get(joint) ?? 0) + share * Math.max(0, part));
    return { shares: pull, far: best.far };
  };
}

export function wornShares(faces: readonly WornFace[]): (at: Vector3) => Shares {
  const near: (at: Vector3) => WornSpot = wornNear(faces);
  return (at: Vector3): Shares => near(at).shares;
}

export function blended(from: Shares, to: Shares, share: number): Shares {
  const whole: Map<string, number> = new Map<string, number>();
  for (const [shares, part] of [[from, 1 - share], [to, share]] as const) for (const [joint, weight] of shares) if (part > 0) whole.set(joint, (whole.get(joint) ?? 0) + weight * part);
  return whole;
}

export function evened(hold: (at: Vector3) => Shares, half: number): (at: Vector3) => Shares {
  return (at: Vector3): Shares => {
    const share: number = (1 - smooth(0, half, Math.abs(at.x))) / 2;
    return share === 0 ? hold(at) : blended(hold(at), hold(new Vector3(-at.x, at.y, at.z)), share);
  };
}

export interface Drape {
  readonly half: number;
  readonly low: number;
  readonly high: number;
  readonly top: readonly [number, number];
  readonly front: readonly [number, number];
  readonly free: readonly [number, number];
}

export function draped(hold: (at: Vector3) => Shares, farFrom: (at: Vector3) => number, { half, low, high, top, front, free }: Drape): (at: Vector3) => Shares {
  const across = ({ x, z }: Vector3, y: number): Shares => {
    const side = (from: number): Shares => hold(new Vector3(from, y, z));
    return Math.abs(x) >= half ? side(x) : blended(side(-half), side(half), (x + half) / (2 * half));
  };
  return (at: Vector3): Shares => {
    const near: number = at.y <= low ? 0 : (1 - smooth(...top, at.y)) * smooth(...front, at.z);
    const share: number = near === 0 ? 0 : near * smooth(...free, farFrom(at));
    if (share === 0) return hold(at);
    const hung: Shares = at.y >= high ? across(at, at.y) : blended(across(at, low), across(at, high), (at.y - low) / (high - low));
    return blended(hold(at), hung, share);
  };
}

export function strongest(shares: Shares): readonly (readonly [string, number])[] {
  const kept: (readonly [string, number])[] = [...shares].filter(([, share]: readonly [string, number]): boolean => share > 1e-4)
    .toSorted((first: readonly [string, number], second: readonly [string, number]): number => second[1] - first[1]).slice(0, WORN.influences);
  const total: number = kept.reduce((sum: number, [, share]: readonly [string, number]): number => sum + share, 0);
  if (total <= 0) throw new Error('A worn vertex has no joint');
  return kept.map(([joint, share]: readonly [string, number]): readonly [string, number] => [joint, share / total]);
}

export function jointIn(joints: readonly string[], name: string): number {
  const index: number = joints.indexOf(name);
  if (index < 0) throw new Error(`Missing joint ${name}`);
  return index;
}

export function seated(joints: readonly string[], pulls: readonly (readonly [string, number])[]): readonly number[] {
  return Array.from({ length: WORN.influences }, (_: unknown, slot: number): number => {
    const pull: readonly [string, number] | undefined = pulls[slot];
    return pull === undefined ? 0 : jointIn(joints, pull[0]);
  });
}

export function garments(document: Document, names: readonly string[], wanted: string): readonly Garment[] {
  const joints: readonly string[] = required(document.getRoot().listSkins()[0], 'skin').listJoints().map((joint: Node): string => joint.getName());
  return names.flatMap((name: string): readonly Garment[] => {
    const node: Node = required(document.getRoot().listNodes().find((candidate: Node): boolean => candidate.getName() === name), name);
    const world: Matrix4 = new Matrix4().fromArray(node.getWorldMatrix());
    return required(node.getMesh(), `${name} mesh`).listPrimitives().filter((source: Primitive): boolean => source.getMaterial()?.getName() === wanted).map((source: Primitive): Garment => {
      const values = (semantic: string): Accessor => required(source.getAttribute(semantic), semantic);
      const [position, normal, joint, weight] = [values('POSITION'), values('NORMAL'), values('JOINTS_0'), values('WEIGHTS_0')];
      const uv: Accessor | null = source.getAttribute('TEXCOORD_0');
      const order: Accessor = required(source.getIndices(), 'indices');
      const part: ClothPart = emptyPart(wanted);
      const points: readonly WornPoint[] = Array.from({ length: position.getCount() }, (_: unknown, index: number): WornPoint => {
        const at: Vector3 = new Vector3().fromArray(position.getElement(index, [])).applyMatrix4(world);
        const [u = 0, v = 0] = uv?.getElement(index, []) ?? [];
        addVertex(part, at, new Vector3().fromArray(normal.getElement(index, [])).transformDirection(world), u, v);
        const shares: Map<string, number> = new Map<string, number>();
        const pull: readonly number[] = weight.getElement(index, []);
        for (const [slot, which] of joint.getElement(index, []).entries()) {
          const share: number = pull[slot] ?? 0;
          const bone: string = joints[which] ?? '';
          if (share > 0) shares.set(bone, (shares.get(bone) ?? 0) + share);
        }
        return { at, shares };
      });
      for (let index: number = 0; index < order.getCount(); index += 1) part.indices.push(order.getScalar(index));
      return { part, points, material: required(source.getMaterial(), wanted) };
    });
  });
}

export function facesOf(worn: readonly Garment[]): readonly WornFace[] {
  return worn.flatMap(({ part, points }: Garment): readonly WornFace[] => {
    const corner = (slot: number): WornPoint => required(points[part.indices[slot] ?? -1], 'corner');
    return Array.from({ length: part.indices.length / 3 }, (_: unknown, face: number): WornFace => [corner(face * 3), corner(face * 3 + 1), corner(face * 3 + 2)]);
  });
}

export function soupOf(faces: readonly WornFace[]): Soup {
  return { corners: Float64Array.from(faces.flatMap((face: WornFace): readonly number[] => face.flatMap(({ at }: WornPoint): readonly number[] => at.toArray()))) };
}

export function held(part: ClothPart, worn: (at: Vector3) => Shares, jointOf: (name: string) => number): Skinned {
  const joints: number[] = [];
  const weights: number[] = [];
  for (let at: number = 0; at < part.positions.length; at += 3) {
    const shares = strongest(worn(new Vector3().fromArray(part.positions, at)));
    for (let slot: number = 0; slot < WORN.influences; slot += 1) {
      const [joint, share] = shares[slot] ?? [null, 0];
      joints.push(joint === null ? 0 : jointOf(joint));
      weights.push(share);
    }
  }
  return { ...part, joints, weights };
}

export function joined(material: string, parts: readonly Skinned[]): Skinned {
  const whole: Skinned = { material, positions: [], normals: [], uvs: [], indices: [], joints: [], weights: [] };
  for (const part of parts) {
    const first: number = whole.positions.length / 3;
    for (const index of part.indices) whole.indices.push(first + index);
    for (const key of ['positions', 'normals', 'uvs', 'joints', 'weights'] as const) for (const value of part[key]) whole[key].push(value);
  }
  return whole;
}

function rounded(values: readonly number[], steps: number): Float32Array {
  return Float32Array.from(values, (value: number): number => Math.round(value * steps) / steps);
}

export function roundedWeights(weights: readonly number[]): Float32Array {
  const fine: Float32Array = rounded(weights, FINE.weight);
  for (let first: number = 0; first < fine.length; first += WORN.influences) {
    const slots: readonly number[] = Array.from({ length: WORN.influences }, (_: unknown, slot: number): number => first + slot);
    const most: number = slots.reduce((best: number, slot: number): number => ((fine[slot] ?? 0) > (fine[best] ?? 0) ? slot : best), first);
    fine[most] = 1 - slots.reduce((sum: number, slot: number): number => sum + (slot === most ? 0 : (fine[slot] ?? 0)), 0);
  }
  return fine;
}

export function blank(like: unknown, length: number): Values {
  if (like instanceof Float32Array) return new Float32Array(length);
  if (like instanceof Uint32Array) return new Uint32Array(length);
  if (like instanceof Uint16Array) return new Uint16Array(length);
  if (like instanceof Int16Array) return new Int16Array(length);
  if (like instanceof Uint8Array) return new Uint8Array(length);
  if (like instanceof Int8Array) return new Int8Array(length);
  throw new Error('Unsupported values');
}

export function byteWeights(weights: readonly number[]): readonly number[] {
  const steps: readonly number[] = weights.map((weight: number): number => Math.round(weight * FINE.byte));
  const most: number = steps.indexOf(Math.max(...steps));
  const spare: number = FINE.byte - steps.reduce((sum: number, step: number): number => sum + step, 0);
  return steps.map((step: number, slot: number): number => (slot === most ? step + spare : step) / FINE.byte);
}

export function primitiveOf(document: Document, buffer: GltfBuffer, part: Skinned, material: Material): Primitive {
  const accessor = (array: Float32Array | Uint16Array, type: 'SCALAR' | 'VEC2' | 'VEC3' | 'VEC4'): Accessor => document.createAccessor().setArray(array).setType(type).setBuffer(buffer);
  return document.createPrimitive().setMaterial(material)
    .setAttribute('POSITION', accessor(rounded(part.positions, FINE.position), 'VEC3'))
    .setAttribute('NORMAL', accessor(rounded(part.normals, FINE.normal), 'VEC3'))
    .setAttribute('TEXCOORD_0', accessor(rounded(part.uvs, FINE.uv), 'VEC2'))
    .setAttribute('JOINTS_0', accessor(new Uint16Array(part.joints), 'VEC4'))
    .setAttribute('WEIGHTS_0', accessor(roundedWeights(part.weights), 'VEC4'))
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
