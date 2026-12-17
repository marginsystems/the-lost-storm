import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Accessor, Document, Material, Mesh, Node, Primitive, Property, Scene, Skin, Texture } from '@gltf-transform/core';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { mergeDocuments, prune, transformMesh, unpartition } from '@gltf-transform/functions';
import { MeshoptDecoder } from 'meshoptimizer';
import { Box3, Euler, MathUtils, Matrix4, Vector3 } from 'three';
import type { Fields } from '../sim/content/read.ts';
import { choice, each, fields, flag, items, numeric, text } from '../sim/content/read.ts';
import type { Anchor, FitGoal, HeadShape, HelmetShape, Placement } from './helmet-fit.ts';
import { fitHelmet, headShape } from './helmet-fit.ts';
import type { BentVertex, CheekGraft, FaceMarks, Point, Warp } from './helmet-reshape.ts';
import { bendVertex, cheekGrafter, faceWarp } from './helmet-reshape.ts';

const BUILD = {
  out: 'public/models/wear/{frame}/helms/{piece}.glb',
  body: 'public/models/characters/{frame}.glb',
  plan: 'tools/helmets.json',
  headMesh: 'Head',
  eyesMesh: 'Eyes',
  headJoint: 'Head',
  bodyMesh: 'body',
  mageHeadJoint: 'DEF-spine.006',
  mageEyeMaterial: 'eyes',
  mageHeadWeight: 0.5,
  mageHeadScale: 0.72,
  mageDomeCenter: [0, 1.382, -0.005],
  mageDomeRadii: [0.068, 0.071, 0.073],
  mageDomeMinY: 1.388,
  mageDomeMaxZ: 0.015,
  mageDomeRings: 10,
  mageDomeSegments: 24,
  every: 3,
  maxHeadSamples: 220,
  influences: 4,
  texture: '512',
  webpQuality: '84',
  lowest: 0.3,
  highest: 2.4,
  steps: 8,
  leastClearance: 0.001,
} as const;

const ANCHORS: readonly Anchor[] = ['crown', 'base'];

interface FrameOverride {
  readonly clearance?: number;
  readonly crown?: number;
  readonly forward?: number;
  readonly lift?: number;
  readonly widen?: number;
  readonly cut?: number;
  readonly floor?: number | null;
  readonly preCut?: number;
  readonly minRoughness?: number;
  readonly maxMetallic?: number;
  readonly stretch?: readonly [number, number, number];
  readonly shift?: readonly [number, number, number];
}

interface PartPlan {
  readonly file: string;
  readonly turn: readonly [number, number, number];
  readonly clearance: number;
  readonly crown: number;
  readonly forward: number;
  readonly lift: number;
  readonly widen: number;
  readonly anchor: Anchor;
  readonly saturation: number;
  readonly cut: number;
  readonly floor: number | null;
  readonly stretch: readonly [number, number, number];
  readonly shift: readonly [number, number, number];
  readonly finish: Finish | null;
  readonly face: FacePlan | null;
  readonly frames: Readonly<Record<string, FrameOverride>>;
}

interface FacePlan {
  readonly eyes: number;
  readonly mouth: number;
  readonly mouthBelowEyes: Fields;
}

interface Finish {
  readonly colour: readonly [number, number, number];
  readonly metallic: number;
  readonly roughness: number;
  readonly keepMaps: boolean;
}

interface PiecePlan {
  readonly piece: string;
  readonly parts: readonly PartPlan[];
}

interface FrameTarget {
  readonly frame: string;
  readonly body: string;
}

interface Body {
  readonly frame: string;
  readonly eye: number;
  readonly document: Document;
  readonly skin: Skin;
  readonly parent: Node | null;
  readonly headIndex: number;
  readonly points: readonly Vector3[];
  readonly joint: number;
  readonly facing: number;
  readonly scale: number;
}

function framed(path: string, frame: string): string {
  return path.replaceAll('{frame}', frame);
}

function triple(part: Fields, key: string, where: string): number[] {
  return items(part[key], `${where}.${key}`).map((value: unknown): number => {
    if (typeof value !== 'number') throw new Error(`${where}.${key} holds a value that is not a number`);
    return value;
  });
}

function readFinish(finish: Fields, where: string): Finish {
  const colour: number[] = triple(finish, 'colour', where);
  return {
    colour: [colour[0] ?? 0, colour[1] ?? 0, colour[2] ?? 0],
    metallic: numeric(finish, 'metallic', where),
    roughness: numeric(finish, 'roughness', where),
    keepMaps: finish['keepMaps'] !== undefined && flag(finish, 'keepMaps', where),
  };
}

function finished(document: Document, finish: Finish | null): void {
  if (finish === null) return;
  for (const material of document.getRoot().listMaterials()) {
    if (!finish.keepMaps) {
      material
        .setBaseColorTexture(null)
        .setMetallicRoughnessTexture(null)
        .setEmissiveTexture(null)
        .setEmissiveFactor([0, 0, 0]);
    }
    material
      .setBaseColorFactor([finish.colour[0], finish.colour[1], finish.colour[2], 1])
      .setMetallicFactor(finish.metallic)
      .setRoughnessFactor(finish.roughness);
  }
}

function readFace(face: Fields, where: string): FacePlan {
  return { eyes: numeric(face, 'eyes', where), mouth: numeric(face, 'mouth', where), mouthBelowEyes: fields(face['mouthBelowEyes'], `${where}.mouthBelowEyes`) };
}

function readOverride(raw: Fields, where: string): FrameOverride {
  const stretch: number[] | undefined = raw['stretch'] === undefined ? undefined : triple(raw, 'stretch', where);
  const shift: number[] | undefined = raw['shift'] === undefined ? undefined : triple(raw, 'shift', where);
  return {
    ...(raw['clearance'] === undefined ? {} : { clearance: numeric(raw, 'clearance', where) }),
    ...(raw['crown'] === undefined ? {} : { crown: numeric(raw, 'crown', where) }),
    ...(raw['forward'] === undefined ? {} : { forward: numeric(raw, 'forward', where) }),
    ...(raw['lift'] === undefined ? {} : { lift: numeric(raw, 'lift', where) }),
    ...(raw['widen'] === undefined ? {} : { widen: numeric(raw, 'widen', where) }),
    ...(raw['cut'] === undefined ? {} : { cut: numeric(raw, 'cut', where) }),
    ...(raw['floor'] === undefined ? {} : { floor: raw['floor'] === null ? null : numeric(raw, 'floor', where) }),
    ...(raw['preCut'] === undefined ? {} : { preCut: numeric(raw, 'preCut', where) }),
    ...(raw['minRoughness'] === undefined ? {} : { minRoughness: numeric(raw, 'minRoughness', where) }),
    ...(raw['maxMetallic'] === undefined ? {} : { maxMetallic: numeric(raw, 'maxMetallic', where) }),
    ...(stretch === undefined ? {} : { stretch: [stretch[0] ?? 1, stretch[1] ?? 1, stretch[2] ?? 1] as const }),
    ...(shift === undefined ? {} : { shift: [shift[0] ?? 0, shift[1] ?? 0, shift[2] ?? 0] as const }),
  };
}

function readFrames(raw: unknown, where: string): Readonly<Record<string, FrameOverride>> {
  if (raw === undefined) return {};
  const map: Record<string, FrameOverride> = {};
  for (const [key, value] of Object.entries(fields(raw, where))) map[key] = readOverride(fields(value, `${where}.${key}`), `${where}.${key}`);
  return map;
}

function readPlan(): PiecePlan[] {
  const where: string = 'helmets';
  return each(JSON.parse(readFileSync(BUILD.plan, 'utf8')), where, (entry: unknown, at: string): PiecePlan => {
    const piece: Fields = fields(entry, at);
    return {
      piece: text(piece, 'piece', at),
      parts: each(piece['parts'], `${at}.parts`, (raw: unknown, partAt: string): PartPlan => {
        const part: Fields = fields(raw, partAt);
        const turn: number[] = triple(part, 'turn', partAt);
        const stretch: number[] = triple(part, 'stretch', partAt);
        const shift: number[] = triple(part, 'shift', partAt);
        return {
          file: text(part, 'file', partAt),
          turn: [turn[0] ?? 0, turn[1] ?? 0, turn[2] ?? 0],
          clearance: numeric(part, 'clearance', partAt),
          crown: numeric(part, 'crown', partAt),
          forward: numeric(part, 'forward', partAt),
          lift: numeric(part, 'lift', partAt),
          widen: numeric(part, 'widen', partAt),
          anchor: choice(part, 'anchor', ANCHORS, partAt),
          saturation: numeric(part, 'saturation', partAt),
          cut: numeric(part, 'cut', partAt),
          floor: part['floor'] === null ? null : numeric(part, 'floor', partAt),
          stretch: [stretch[0] ?? 1, stretch[1] ?? 1, stretch[2] ?? 1],
          shift: [shift[0] ?? 0, shift[1] ?? 0, shift[2] ?? 0],
          finish: part['finish'] === null ? null : readFinish(fields(part['finish'], `${partAt}.finish`), `${partAt}.finish`),
          face: part['face'] === undefined ? null : readFace(fields(part['face'], `${partAt}.face`), `${partAt}.face`),
          frames: readFrames(part['frames'], `${partAt}.frames`),
        };
      }),
    };
  });
}

function heroFrames(): FrameTarget[] {
  const where: string = 'helmets';
  const player: Fields = fields(JSON.parse(readFileSync('data/player.json', 'utf8')), 'player');
  const rigIds: string[] = each(player['heroes'], 'heroes', (entry: unknown, at: string): string => text(fields(entry, at), 'rig', at));
  const rigs: Fields[] = each(JSON.parse(readFileSync('data/rigs.json', 'utf8')), 'rigs', (entry: unknown, at: string): Fields => fields(entry, at));
  const byFrame: Map<string, string> = new Map<string, string>();
  for (const rig of rigs) {
    if (!rigIds.includes(text(rig, 'id', where))) continue;
    const frame: string = text(rig, 'frame', where);
    if (frame !== '' && !byFrame.has(frame)) byFrame.set(frame, frame === 'mage' ? `public/${text(rig, 'url', where)}` : framed(BUILD.body, frame));
  }
  return [...byFrame.entries()].map(([frame, body]: [string, string]): FrameTarget => ({ frame, body }));
}

function positionsOf(primitive: Primitive): Vector3[] {
  const accessor: Accessor | null = primitive.getAttribute('POSITION');
  if (accessor === null) return [];
  return Array.from({ length: accessor.getCount() }, (_: unknown, index: number): Vector3 => new Vector3().fromArray(accessor.getElement(index, [0, 0, 0])));
}

function findMeshNode(document: Document, name: string): Node | undefined {
  return document
    .getRoot()
    .listNodes()
    .find((node: Node): boolean => node.getName() === name && node.getMesh() !== null);
}

function meshNode(document: Document, name: string): Node {
  const found: Node | undefined = findMeshNode(document, name);
  if (found === undefined) throw new Error(`no mesh node ${name}`);
  return found;
}

function pointsOf(node: Node): Vector3[] {
  return (node.getMesh()?.listPrimitives() ?? []).flatMap(positionsOf);
}

function weightedHeadPoints(node: Node, headIndex: number): Vector3[] {
  const found: Vector3[] = [];
  const joints: number[] = [0, 0, 0, 0];
  const weights: number[] = [0, 0, 0, 0];
  for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
    const positions: Accessor | null = primitive.getAttribute('POSITION');
    const jointAttr: Accessor | null = primitive.getAttribute('JOINTS_0');
    const weightAttr: Accessor | null = primitive.getAttribute('WEIGHTS_0');
    if (positions === null || jointAttr === null || weightAttr === null) continue;
    for (let index: number = 0; index < positions.getCount(); index += 1) {
      jointAttr.getElement(index, joints);
      weightAttr.getElement(index, weights);
      let headWeight: number = 0;
      for (let slot: number = 0; slot < BUILD.influences; slot += 1) if (joints[slot] === headIndex) headWeight += weights[slot] ?? 0;
      if (headWeight >= BUILD.mageHeadWeight) found.push(new Vector3().fromArray(positions.getElement(index, [0, 0, 0])));
    }
  }
  const [cx, cy, cz]: readonly [number, number, number] = BUILD.mageDomeCenter;
  const [rx, ry, rz]: readonly [number, number, number] = BUILD.mageDomeRadii;
  for (let ring: number = 1; ring <= BUILD.mageDomeRings; ring += 1) {
    const phi: number = (ring / BUILD.mageDomeRings) * (Math.PI / 2);
    for (let seg: number = 0; seg < BUILD.mageDomeSegments; seg += 1) {
      const theta: number = (seg / BUILD.mageDomeSegments) * Math.PI * 2;
      const point: Vector3 = new Vector3(cx + rx * Math.cos(phi) * Math.sin(theta), cy + ry * Math.sin(phi), cz + rz * Math.cos(phi) * Math.cos(theta));
      if (point.y >= BUILD.mageDomeMinY && point.z <= BUILD.mageDomeMaxZ) found.push(point);
    }
  }
  return found;
}

async function readBody(io: NodeIO, target: FrameTarget): Promise<Body> {
  const { frame } = target;
  const document: Document = await io.read(target.body);
  const headNode: Node | undefined = findMeshNode(document, BUILD.headMesh);
  const node: Node = headNode ?? meshNode(document, BUILD.bodyMesh);
  const skin: Skin | null = node.getSkin();
  if (skin === null) throw new Error(`${frame} head is not skinned`);
  const jointName: string = headNode === undefined ? BUILD.mageHeadJoint : BUILD.headJoint;
  const headIndex: number = skin.listJoints().findIndex((joint: Node): boolean => joint.getName() === jointName);
  const binds: Accessor | null = skin.getInverseBindMatrices();
  if (headIndex < 0 || binds === null) throw new Error(`${frame} skin has no ${jointName}`);
  const joint: Vector3 = new Vector3().setFromMatrixPosition(new Matrix4().fromArray(binds.getElement(headIndex, Array.from({ length: 16 }, (): number => 0))).invert());
  const points: Vector3[] = headNode === undefined ? weightedHeadPoints(node, headIndex) : pointsOf(node);
  const centre: Vector3 = new Box3().setFromPoints(points).getCenter(new Vector3());
  const eyePoints: Vector3[] = headNode === undefined
    ? (node.getMesh()?.listPrimitives() ?? []).filter((primitive: Primitive): boolean => primitive.getMaterial()?.getName() === BUILD.mageEyeMaterial).flatMap(positionsOf)
    : pointsOf(meshNode(document, BUILD.eyesMesh));
  const eyes: Vector3 = new Box3().setFromPoints(eyePoints).getCenter(new Vector3());
  return { frame, eye: eyes.y, document, skin, parent: node.getParentNode(), headIndex, points, joint: joint.y, facing: eyes.z >= centre.z ? 1 : -1, scale: headNode === undefined ? BUILD.mageHeadScale : 1 };
}

function meshNodesOf(document: Document): Node[] {
  return document
    .getRoot()
    .listNodes()
    .filter((node: Node): boolean => node.getMesh() !== null);
}

function bakeInto(document: Document, matrix: Matrix4): void {
  for (const node of meshNodesOf(document)) {
    const mesh: Mesh | null = node.getMesh();
    if (mesh === null) continue;
    transformMesh(mesh, matrix.clone().multiply(new Matrix4().fromArray(node.getWorldMatrix())).toArray());
  }
}

function shapeOf(document: Document): HelmetShape {
  const positions: number[] = [];
  const indices: number[] = [];
  for (const node of meshNodesOf(document)) {
    for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
      const start: number = positions.length / 3;
      const points: Vector3[] = positionsOf(primitive);
      for (const point of points) positions.push(point.x, point.y, point.z);
      const order: Accessor | null = primitive.getIndices();
      if (order === null) for (let index: number = 0; index < points.length; index += 1) indices.push(start + index);
      else for (let index: number = 0; index < order.getCount(); index += 1) indices.push(start + order.getScalar(index));
    }
  }
  return { positions, indices };
}

function trimBelow(document: Document, primitive: Primitive, floor: number): void {
  const points: Vector3[] = positionsOf(primitive);
  const order: Accessor | null = primitive.getIndices();
  const corners: number[] = order === null ? points.map((_: Vector3, index: number): number => index) : Array.from({ length: order.getCount() }, (_: unknown, index: number): number => order.getScalar(index));
  const kept: number[] = [];
  for (let at: number = 0; at + 2 < corners.length; at += 3) {
    const triangle: number[] = [corners[at] ?? 0, corners[at + 1] ?? 0, corners[at + 2] ?? 0];
    if (triangle.some((corner: number): boolean => (points[corner]?.y ?? floor) >= floor)) kept.push(...triangle);
  }
  primitive.setIndices(document.createAccessor().setArray(new Uint32Array(kept)).setType('SCALAR'));
}

function preTrimDocument(document: Document, ratio: number): void {
  const all: Vector3[] = meshNodesOf(document).flatMap((node: Node): Vector3[] => (node.getMesh()?.listPrimitives() ?? []).flatMap(positionsOf));
  if (all.length === 0) return;
  const box: Box3 = new Box3().setFromPoints(all);
  const cutY: number = box.min.y + (box.max.y - box.min.y) * ratio;
  for (const node of meshNodesOf(document)) {
    for (const primitive of node.getMesh()?.listPrimitives() ?? []) trimBelow(document, primitive, cutY);
  }
}

function indexedShapeOf(document: Document): HelmetShape {
  const positions: number[] = [];
  const indices: number[] = [];
  for (const node of meshNodesOf(document)) {
    for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
      const points: Vector3[] = positionsOf(primitive);
      const order: Accessor | null = primitive.getIndices();
      const raw: number[] = order === null ? points.map((_: Vector3, index: number): number => index) : Array.from({ length: order.getCount() }, (_: unknown, index: number): number => order.getScalar(index));
      const remap: Map<number, number> = new Map<number, number>();
      for (const oldIndex of raw) {
        let nextIndex: number | undefined = remap.get(oldIndex);
        if (nextIndex === undefined) {
          nextIndex = positions.length / 3;
          remap.set(oldIndex, nextIndex);
          const point: Vector3 | undefined = points[oldIndex];
          positions.push(point?.x ?? 0, point?.y ?? 0, point?.z ?? 0);
        }
        indices.push(nextIndex);
      }
    }
  }
  return { positions, indices };
}

function rigid(document: Document, primitive: Primitive, joint: number): void {
  const count: number = primitive.getAttribute('POSITION')?.getCount() ?? 0;
  const joints: Uint16Array = new Uint16Array(count * BUILD.influences);
  const weights: Float32Array = new Float32Array(count * BUILD.influences);
  for (let vertex: number = 0; vertex < count; vertex += 1) {
    joints[vertex * BUILD.influences] = joint;
    weights[vertex * BUILD.influences] = 1;
  }
  primitive.setAttribute('JOINTS_0', document.createAccessor().setArray(joints).setType('VEC4'));
  primitive.setAttribute('WEIGHTS_0', document.createAccessor().setArray(weights).setType('VEC4'));
}

function shrinkTexture(texture: Texture, folder: string, index: number): void {
  const image: Uint8Array | null = texture.getImage();
  if (image === null) return;
  const source: string = join(folder, `${index}.src`);
  const target: string = join(folder, `${index}.webp`);
  writeFileSync(source, image);
  execFileSync('cwebp', ['-quiet', '-q', BUILD.webpQuality, '-m', '6', '-resize', BUILD.texture, '0', source, '-o', target]);
  texture.setImage(new Uint8Array(readFileSync(target)));
  texture.setMimeType('image/webp');
  texture.setURI('');
}

function desaturate(document: Document, saturation: number): void {
  if (saturation === 1) return;
  const folder: string = mkdtempSync(join(tmpdir(), 'helmet-colour-'));
  document
    .getRoot()
    .listMaterials()
    .forEach((material: Material, index: number): void => {
      const texture: Texture | null = material.getBaseColorTexture();
      const image: Uint8Array | null = texture?.getImage() ?? null;
      if (texture === null || image === null) return;
      const source: string = join(folder, `${index}.src`);
      const target: string = join(folder, `${index}.png`);
      writeFileSync(source, image);
      execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', source, '-vf', `hue=s=${saturation}`, target]);
      texture.setImage(new Uint8Array(readFileSync(target)));
      texture.setMimeType('image/png');
    });
}

function clampReflectance(document: Document, minRoughness: number | undefined, maxMetallic: number | undefined): void {
  if (minRoughness === undefined && maxMetallic === undefined) return;
  const folder: string = mkdtempSync(join(tmpdir(), 'helmet-rough-'));
  const byTexture: Map<Texture, Map<number, Material[]>> = new Map<Texture, Map<number, Material[]>>();
  for (const material of document.getRoot().listMaterials()) {
    if (maxMetallic !== undefined) material.setMetallicFactor(Math.min(material.getMetallicFactor(), maxMetallic));
    if (minRoughness === undefined || minRoughness <= 0) continue;
    const effectiveFactor: number = Math.max(material.getRoughnessFactor(), minRoughness);
    material.setRoughnessFactor(effectiveFactor);
    const mr: Texture | null = material.getMetallicRoughnessTexture();
    if (mr === null || mr.getImage() === null) continue;
    const requiredGreen: number = Math.min(255, Math.max(0, Math.ceil((minRoughness / effectiveFactor) * 255)));
    if (requiredGreen <= 0) continue;
    let groups: Map<number, Material[]> | undefined = byTexture.get(mr);
    if (groups === undefined) {
      groups = new Map<number, Material[]>();
      byTexture.set(mr, groups);
    }
    const bucket: Material[] = groups.get(requiredGreen) ?? [];
    bucket.push(material);
    groups.set(requiredGreen, bucket);
  }
  let index: number = 0;
  for (const [mr, groups] of byTexture) {
    const image: Uint8Array | null = mr.getImage();
    if (image === null) continue;
    const split: boolean = groups.size > 1;
    for (const [floorByte, materials] of groups) {
      const source: string = join(folder, `${index}.src`);
      const target: string = join(folder, `${index}.png`);
      index += 1;
      writeFileSync(source, image);
      execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', source, '-vf', `lutrgb=g='max(val,${floorByte})'`, target]);
      const clamped: Uint8Array = new Uint8Array(readFileSync(target));
      if (!split) {
        mr.setImage(clamped);
        mr.setMimeType('image/png');
      } else {
        const copy: Texture = document.createTexture(mr.getName()).setImage(clamped).setMimeType('image/png');
        for (const material of materials) material.setMetallicRoughnessTexture(copy);
      }
    }
  }
}

function reshapeFace(document: Document, face: FacePlan, body: Body): void {
  const primitives: Primitive[] = meshNodesOf(document).flatMap((node: Node): Primitive[] => node.getMesh()?.listPrimitives() ?? []);
  const box: Box3 = new Box3().setFromPoints(primitives.flatMap(positionsOf));
  const height: number = box.max.y - box.min.y;
  const marks: FaceMarks = { bottom: box.min.y, top: box.max.y, slit: box.min.y + height * face.eyes, mouthSlit: box.min.y + height * face.mouth, eye: body.eye, mouth: body.eye - numeric(face.mouthBelowEyes, body.frame, 'helmets.face.mouthBelowEyes') };
  bendAll(primitives, faceWarp(marks));
  graftCheek(document, primitives, body.eye);
}

function primitiveShape(primitive: Primitive): HelmetShape {
  const positions: number[] = positionsOf(primitive).flatMap((point: Vector3): number[] => [point.x, point.y, point.z]);
  const order: Accessor | null = primitive.getIndices();
  const count: number = order === null ? positions.length / 3 : order.getCount();
  return { positions, indices: Array.from({ length: count }, (_: unknown, index: number): number => (order === null ? index : order.getScalar(index))) };
}

function graftedElement(semantic: string, value: readonly number[], graft: CheekGraft, at: number): number[] {
  switch (semantic) {
    case 'POSITION':
      return [graft.positions[at * 3] ?? 0, graft.positions[at * 3 + 1] ?? 0, graft.positions[at * 3 + 2] ?? 0];
    case 'NORMAL':
      return [-(value[0] ?? 0), value[1] ?? 0, value[2] ?? 1];
    case 'TANGENT':
      return [-(value[0] ?? 0), value[1] ?? 0, value[2] ?? 0, -(value[3] ?? 1)];
    default:
      return [...value];
  }
}

function graftCheek(document: Document, primitives: readonly Primitive[], eye: number): void {
  const graft: (shape: HelmetShape) => CheekGraft = cheekGrafter(shapeOf(document), eye);
  for (const primitive of primitives) {
    const made: CheekGraft = graft(primitiveShape(primitive));
    for (const semantic of primitive.listSemantics()) {
      const source: Accessor | null = primitive.getAttribute(semantic);
      if (source === null) continue;
      const size: number = source.getElementSize();
      const count: number = source.getCount();
      const extended: Float32Array = new Float32Array((count + made.sources.length) * size);
      const element: number[] = Array.from({ length: size }, (): number => 0);
      for (let index: number = 0; index < count; index += 1) extended.set(source.getElement(index, element), index * size);
      made.sources.forEach((vertex: number, at: number): void => {
        extended.set(graftedElement(semantic, source.getElement(vertex, element), made, at), (count + at) * size);
      });
      primitive.setAttribute(semantic, document.createAccessor().setType(source.getType()).setArray(extended));
    }
    primitive.setIndices(document.createAccessor().setType('SCALAR').setArray(new Uint32Array(made.indices)));
  }
}

function bendAll(primitives: readonly Primitive[], warp: Warp): void {
  const done: Set<Accessor> = new Set<Accessor>();
  for (const primitive of primitives) {
    const position: Accessor | null = primitive.getAttribute('POSITION');
    const normal: Accessor | null = primitive.getAttribute('NORMAL');
    if (position === null || normal === null || done.has(position)) continue;
    done.add(position);
    for (let index: number = 0; index < position.getCount(); index += 1) {
      const [px, py, pz]: number[] = position.getElement(index, [0, 0, 0]);
      const [nx, ny, nz]: number[] = normal.getElement(index, [0, 0, 0]);
      const point: Point = [px ?? 0, py ?? 0, pz ?? 0];
      const bent: BentVertex = bendVertex(point, [nx ?? 0, ny ?? 0, nz ?? 1], warp);
      position.setElement(index, [...bent.point]);
      normal.setElement(index, [...bent.normal]);
    }
  }
}

async function partFor(io: NodeIO, folder: string, part: PartPlan, body: Body, joint: number, report: string[], label: string): Promise<Document> {
  const over: FrameOverride = part.frames[body.frame] ?? {};
  const stretch: readonly [number, number, number] = over.stretch ?? part.stretch;
  const shift: readonly [number, number, number] = over.shift ?? [part.shift[0] * body.scale, part.shift[1] * body.scale, part.shift[2] * body.scale];
  const cut: number = over.cut ?? part.cut * body.scale;
  const floor: number | null = over.floor !== undefined ? over.floor : part.floor === null ? null : part.floor * body.scale;
  const clearance: number = over.clearance ?? part.clearance;
  const crown: number = over.crown ?? part.crown;
  const forward: number = over.forward ?? part.forward * body.scale;
  const lift: number = over.lift ?? part.lift * body.scale;
  const widen: number = over.widen ?? part.widen;
  const document: Document = await io.read(join(folder, part.file));
  const turn: Matrix4 = new Matrix4().makeRotationFromEuler(new Euler(MathUtils.degToRad(part.turn[0]), MathUtils.degToRad(part.turn[1] + (body.facing > 0 ? 0 : 180)), MathUtils.degToRad(part.turn[2])));
  bakeInto(document, new Matrix4().makeScale(stretch[0], stretch[1], stretch[2]).multiply(turn));
  desaturate(document, part.saturation);
  finished(document, part.finish);
  clampReflectance(document, over.minRoughness, over.maxMetallic);
  for (const node of meshNodesOf(document)) node.setMatrix(new Matrix4().toArray());
  if (over.preCut !== undefined) preTrimDocument(document, over.preCut);
  const goal: FitGoal = { anchor: part.anchor, clearance, crown, forward: forward * body.facing, lift, lowest: BUILD.lowest, highest: BUILD.highest * widen, steps: BUILD.steps };
  const stride: number = Math.max(BUILD.every, Math.ceil(body.points.length / BUILD.maxHeadSamples));
  const head: HeadShape = headShape(body.points, body.joint + cut, stride);
  const shape: HelmetShape = over.preCut !== undefined ? indexedShapeOf(document) : shapeOf(document);
  const placed: Placement = fitHelmet(shape, head, goal);
  report.push(`  ${label}: scale ${placed.scale.toFixed(4)}, ${(placed.clearance * 1000).toFixed(1)} mm clear over ${placed.covered} of ${head.points.length} head points`);
  if (placed.covered > 0 && placed.clearance < BUILD.leastClearance) throw new Error(`${label} is only ${(placed.clearance * 1000).toFixed(1)} mm off the head`);
  const place: Matrix4 = new Matrix4().makeTranslation(placed.offset.x + shift[0], placed.offset.y + shift[1], placed.offset.z + shift[2] * body.facing).multiply(new Matrix4().makeScale(placed.scale, placed.scale, placed.scale));
  for (const node of meshNodesOf(document)) {
    const mesh: Mesh | null = node.getMesh();
    if (mesh === null) continue;
    transformMesh(mesh, place.toArray());
    for (const primitive of mesh.listPrimitives()) if (floor !== null) trimBelow(document, primitive, body.joint + floor);
  }
  if (part.face !== null) reshapeFace(document, part.face, body);
  for (const node of meshNodesOf(document)) for (const primitive of node.getMesh()?.listPrimitives() ?? []) rigid(document, primitive, joint);
  return document;
}

async function buildPiece(io: NodeIO, target: FrameTarget, folder: string, piece: PiecePlan): Promise<string[]> {
  const { frame } = target;
  const body: Body = await readBody(io, target);
  const targetDoc: Document = body.document;
  const report: string[] = [];
  for (const node of meshNodesOf(targetDoc)) node.dispose();
  for (const animation of targetDoc.getRoot().listAnimations()) animation.dispose();
  for (const extension of targetDoc.getRoot().listExtensionsUsed()) extension.dispose();
  const mesh: Mesh = targetDoc.createMesh(piece.piece);
  const sources: Document[] = await Promise.all(piece.parts.map(async (part: PartPlan, index: number): Promise<Document> => partFor(io, folder, part, body, body.headIndex, report, `${frame} ${piece.piece} ${index + 1}`)));
  for (const source of sources) {
    const sourceNodes: Node[] = meshNodesOf(source);
    const merged: Map<Property, Property> = mergeDocuments(targetDoc, source);
    for (const node of sourceNodes) {
      const copy: Property | undefined = merged.get(node);
      const copied: Node | undefined = targetDoc
        .getRoot()
        .listNodes()
        .find((candidate: Node): boolean => candidate === copy);
      for (const primitive of copied?.getMesh()?.listPrimitives() ?? []) mesh.addPrimitive(primitive);
      copied?.dispose();
    }
  }
  const scene: Scene | null = targetDoc.getRoot().getDefaultScene();
  for (const other of targetDoc.getRoot().listScenes()) if (other !== scene) other.dispose();
  const node: Node = targetDoc.createNode(piece.piece).setMesh(mesh).setSkin(body.skin);
  if (body.parent === null) scene?.addChild(node);
  else body.parent.addChild(node);
  await targetDoc.transform(prune(), unpartition());
  const textures: string = mkdtempSync(join(tmpdir(), 'helmets-'));
  targetDoc
    .getRoot()
    .listTextures()
    .forEach((texture: Texture, index: number): void => shrinkTexture(texture, textures, index));
  await io.write(framed(BUILD.out, frame).replace('{piece}', piece.piece.toLowerCase()), targetDoc);
  return report;
}

async function main(): Promise<void> {
  const args: string[] = process.argv.slice(2);
  const frameFlag: number = args.indexOf('--frame');
  const onlyFrame: string | undefined = frameFlag >= 0 ? args[frameFlag + 1] : undefined;
  if (frameFlag >= 0 && (onlyFrame === undefined || onlyFrame === '' || onlyFrame.startsWith('-'))) {
    console.error('Expected a frame name after --frame');
    process.exit(2);
  }
  const positional: string[] = args.filter((_: string, index: number): boolean => frameFlag < 0 || (index !== frameFlag && index !== frameFlag + 1));
  const folder: string | undefined = positional[0];
  if (folder === undefined) {
    console.error('usage: node tools/build-helmets.ts <folder with the source helmets> [Piece,Piece] [--frame name]');
    process.exit(2);
  }
  const allTargets: FrameTarget[] = heroFrames();
  const targets: FrameTarget[] = allTargets.filter((target: FrameTarget): boolean => onlyFrame === undefined || target.frame === onlyFrame);
  if (onlyFrame !== undefined && targets.length === 0) {
    console.error(`Unknown --frame "${onlyFrame}" (available: ${allTargets.map((target: FrameTarget): string => target.frame).join(', ')})`);
    process.exit(2);
  }
  await MeshoptDecoder.ready;
  const io: NodeIO = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const plan: PiecePlan[] = readPlan();
  const only: string | undefined = positional[1];
  const chosen: PiecePlan[] = plan.filter((piece: PiecePlan): boolean => only === undefined || only.split(',').includes(piece.piece));
  const reports: string[][] = await Promise.all(targets.flatMap((target: FrameTarget): Promise<string[]>[] => chosen.map(async (piece: PiecePlan): Promise<string[]> => buildPiece(io, target, folder, piece))));
  console.log(reports.flat().join('\n'));
}

await main();
