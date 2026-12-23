import type { Accessor, Buffer as GltfBuffer, Document, Material, Node, Primitive, Skin } from '@gltf-transform/core';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { statSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { garments, type Garment, type Hung, type Wearer } from './mage-drape-designs.ts';
import { addDrapeBones, drapeShares, strongest, type Shares } from './mage-drape-rig.ts';
import type { ClothPart, Soup, WornPoint } from './mage-drape-shape.ts';

const CONFIG = {
  body: 'public/models/characters/dawn-mage.glb',
  out: 'public/models/wear/mage/drapes.glb',
  sources: ['public/models/wear/mage/default.glb', 'public/models/wear/mage/wardrobe.glb'],
  off: /^hair|Hood|Cowl/,
  arm: /DEF-(?:upper_arm|forearm|hand|palm|f_|thumb|wep)/,
  armShare: 0.35,
  shoulder: 'DEF-upper_arm.L',
  elbow: 'DEF-forearm.L',
  band: [0.7, 1.36],
  nearest: 4,
  cell: 0.02,
  furthestCell: 6,
  influences: 4,
} as const;

interface Loaded {
  readonly name: string;
  readonly points: readonly WornPoint[];
  readonly corners: readonly number[];
}

function required<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new Error(`Missing ${what}`);
  return value;
}

function meshesOf(document: Document): readonly Loaded[] {
  const joints: readonly string[] = required(document.getRoot().listSkins()[0], 'skin').listJoints().map((joint: Node): string => joint.getName());
  return document.getRoot().listNodes().flatMap((node: Node): readonly Loaded[] => {
    const mesh = node.getMesh();
    if (mesh === null || CONFIG.off.test(node.getName())) return [];
    const world: Matrix4 = new Matrix4().fromArray(node.getWorldMatrix());
    const points: WornPoint[] = [];
    const corners: number[] = [];
    for (const part of mesh.listPrimitives()) {
      const position: Accessor = required(part.getAttribute('POSITION'), 'positions');
      const joint: Accessor = required(part.getAttribute('JOINTS_0'), 'joints');
      const weight: Accessor = required(part.getAttribute('WEIGHTS_0'), 'weights');
      const places: readonly Vector3[] = Array.from({ length: position.getCount() }, (_: unknown, index: number): Vector3 => new Vector3().fromArray(position.getElement(index, [])).applyMatrix4(world));
      const near = (index: number): boolean => {
        const height: number = places[index]?.y ?? 0;
        return height >= CONFIG.band[0] && height <= CONFIG.band[1];
      };
      const kept: Map<number, number> = new Map<number, number>();
      const keep = (index: number): number => {
        const known: number | undefined = kept.get(index);
        if (known !== undefined) return known;
        const shares: Map<string, number> = new Map<string, number>();
        const held: number[] = weight.getElement(index, []);
        for (const [slot, which] of joint.getElement(index, []).entries()) {
          const share: number = held[slot] ?? 0;
          if (share > 0) shares.set(joints[which] ?? '', (shares.get(joints[which] ?? '') ?? 0) + share);
        }
        kept.set(index, points.length);
        points.push({ at: required(places[index], 'position'), shares });
        return points.length - 1;
      };
      const order: Accessor = required(part.getIndices(), 'indices');
      for (let index: number = 0; index < order.getCount(); index += 3) {
        const face: readonly number[] = [0, 1, 2].map((corner: number): number => order.getScalar(index + corner));
        if (face.some(near)) corners.push(...face.map(keep));
      }
    }
    return [{ name: node.getName(), points, corners }];
  });
}

function armShare(point: WornPoint): number {
  let share: number = 0;
  for (const [joint, held] of point.shares) if (CONFIG.arm.test(joint)) share += held;
  return share;
}

function soupOf(meshes: readonly Loaded[], keep: (point: WornPoint) => boolean): Soup {
  const corners: number[] = [];
  for (const mesh of meshes) {
    for (let at: number = 0; at < mesh.corners.length; at += 3) {
      const triangle: readonly WornPoint[] = [0, 1, 2].map((corner: number): WornPoint => required(mesh.points[mesh.corners[at + corner] ?? -1], 'corner'));
      if (!triangle.every(keep)) continue;
      for (const { at: point } of triangle) corners.push(point.x, point.y, point.z);
    }
  }
  return { corners: Float64Array.from(corners) };
}

function jointAt(document: Document, name: string): Vector3 {
  const node: Node = required(document.getRoot().listNodes().find((candidate: Node): boolean => candidate.getName() === name), name);
  return new Vector3().fromArray(node.getWorldTranslation());
}

function wearerOf(body: Document, meshes: readonly Loaded[]): Wearer {
  const offArm = (point: WornPoint): boolean => armShare(point) < CONFIG.armShare;
  return {
    torso: soupOf(meshes, offArm),
    arms: soupOf(meshes, (point: WornPoint): boolean => !offArm(point)),
    whole: soupOf(meshes, (): boolean => true),
    shoulder: jointAt(body, CONFIG.shoulder),
    elbow: jointAt(body, CONFIG.elbow),
  };
}

function cellOf(at: Vector3): readonly [number, number, number] {
  return [Math.floor(at.x / CONFIG.cell), Math.floor(at.y / CONFIG.cell), Math.floor(at.z / CONFIG.cell)];
}

function wornShares(points: readonly WornPoint[]): (at: Vector3) => Shares {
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
    for (let reach: number = 1; reach <= CONFIG.furthestCell && near.length < CONFIG.nearest; reach += 1) near = around(at, reach);
    if (near.length === 0) throw new Error(`Nothing worn near ${at.toArray().map((value: number): string => value.toFixed(3)).join(', ')}`);
    const closest: readonly WornPoint[] = near.toSorted((first: WornPoint, second: WornPoint): number => first.at.distanceToSquared(at) - second.at.distanceToSquared(at)).slice(0, CONFIG.nearest);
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

interface Skinned {
  readonly material: string;
  readonly positions: number[];
  readonly normals: number[];
  readonly uvs: number[];
  readonly indices: number[];
  readonly joints: number[];
  readonly weights: number[];
}

function skinned(garment: Garment, worn: (at: Vector3) => Shares, jointOf: (name: string) => number): readonly Skinned[] {
  const merged: Map<string, Skinned> = new Map<string, Skinned>();
  const add = (sheet: Hung, part: ClothPart): void => {
    const into: Skinned = merged.get(part.material) ?? { material: part.material, positions: [], normals: [], uvs: [], indices: [], joints: [], weights: [] };
    merged.set(part.material, into);
    const first: number = into.positions.length / 3;
    for (const index of part.indices) into.indices.push(first + index);
    for (const value of part.positions) into.positions.push(value);
    for (const value of part.normals) into.normals.push(value);
    for (const value of part.uvs) into.uvs.push(value);
    for (const [vertex, degrees] of part.degrees.entries()) {
      const at: Vector3 = new Vector3().fromArray(part.positions, vertex * 3);
      const held = strongest(sheet.chains.length === 0 ? worn(at) : drapeShares(degrees, at.y, sheet.chains, (): Shares => worn(at)));
      for (let slot: number = 0; slot < CONFIG.influences; slot += 1) {
        const [joint, share] = held[slot] ?? [null, 0];
        into.joints.push(joint === null ? 0 : jointOf(joint));
        into.weights.push(share);
      }
    }
  };
  for (const sheet of garment.sheets) for (const part of sheet.parts) add(sheet, part);
  return [...merged.values()];
}

function primitiveOf(document: Document, buffer: GltfBuffer, part: Skinned, material: Material): Primitive {
  const accessor = (array: Float32Array | Uint16Array, type: 'SCALAR' | 'VEC2' | 'VEC3' | 'VEC4'): Accessor => document.createAccessor().setArray(array).setType(type).setBuffer(buffer);
  return document.createPrimitive().setMaterial(material)
    .setAttribute('POSITION', accessor(new Float32Array(part.positions), 'VEC3'))
    .setAttribute('NORMAL', accessor(new Float32Array(part.normals), 'VEC3'))
    .setAttribute('TEXCOORD_0', accessor(new Float32Array(part.uvs), 'VEC2'))
    .setAttribute('JOINTS_0', accessor(new Uint16Array(part.joints), 'VEC4'))
    .setAttribute('WEIGHTS_0', accessor(new Float32Array(part.weights), 'VEC4'))
    .setIndices(accessor(new Uint16Array(part.indices), 'SCALAR'));
}

function bareSkeleton(document: Document): Skin {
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
  return required(root.listSkins()[0], 'skin');
}

function dress(document: Document, made: readonly Garment[], worn: (at: Vector3) => Shares): readonly string[] {
  const skin: Skin = bareSkeleton(document);
  const buffer: GltfBuffer = required(document.getRoot().listBuffers()[0], 'buffer');
  const names: readonly string[] = skin.listJoints().map((joint: Node): string => joint.getName());
  const jointOf = (name: string): number => {
    const index: number = names.indexOf(name);
    if (index < 0) throw new Error(`No joint ${name}`);
    return index;
  };
  const scene = required(document.getRoot().listScenes()[0], 'scene');
  const materials: Map<string, Material> = new Map<string, Material>();
  return made.map((garment: Garment): string => {
    const mesh = document.createMesh(garment.piece);
    let triangles: number = 0;
    for (const part of skinned(garment, worn, jointOf)) {
      const material: Material = materials.get(part.material) ?? document.createMaterial(part.material).setRoughnessFactor(0.85).setMetallicFactor(0);
      materials.set(part.material, material);
      mesh.addPrimitive(primitiveOf(document, buffer, part, material));
      triangles += part.indices.length / 3;
    }
    scene.addChild(document.createNode(garment.piece).setMesh(mesh).setSkin(skin));
    return `${garment.piece}: ${triangles} triangles`;
  });
}

function compress(document: Document): void {
  document.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
}

async function main(): Promise<void> {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const io: NodeIO = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const body: Document = await io.read(CONFIG.body);
  if (addDrapeBones(body)) {
    compress(body);
    await io.write(CONFIG.body, body);
    process.stdout.write(`Added the drape bones to ${CONFIG.body}\n`);
  }
  const wardrobe: readonly Document[] = await Promise.all(CONFIG.sources.map((source: string): Promise<Document> => io.read(source)));
  const meshes: readonly Loaded[] = [body, ...wardrobe].flatMap(meshesOf);
  const report: readonly string[] = dress(body, garments(wearerOf(body, meshes)), wornShares(meshes.flatMap((mesh: Loaded): readonly WornPoint[] => mesh.points)));
  await body.transform(prune());
  compress(body);
  await io.write(CONFIG.out, body);
  process.stdout.write(`${report.join('\n')}\nWrote ${CONFIG.out}: ${Math.round(statSync(CONFIG.out).size / 1024)} KB\n`);
}

if (import.meta.main) await main();
