import type { Accessor, Buffer as GltfBuffer, Document, Mesh, Node, Primitive } from '@gltf-transform/core';
import { NodeIO, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { statSync } from 'node:fs';
import { Vector3 } from 'three';
import { hairUnder, HOODS, type HoodPlan } from './mage-hood-hair.ts';
import { facing, reshaped, turning } from './mage-hood-fit.ts';
import { blank, byteWeights, compress, facesOf, garments, jointIn, required, seated, soupOf, strongest, wornShares, type Shares, type WornFace } from './mage-worn-parts.ts';

const CONFIG = {
  wardrobe: 'public/models/wear/mage/wardrobe.glb',
  out: 'public/models/wear/mage/hoods.glb',
  body: 'public/models/characters/dawn-mage.glb',
  crown: 'hair_crown',
  under: 'hair_hood',
  head: 'DEF-spine.006',
  slots: [0, 1, 2, 3],
} as const;

function nodeOf(document: Document, name: string): Node {
  return required(document.getRoot().listNodes().find((node: Node): boolean => node.getName() === name), name);
}

function partOf(document: Document, name: string): Primitive {
  const node: Node = nodeOf(document, name);
  if (node.getWorldMatrix().some((value: number, at: number): boolean => value !== (at % 5 === 0 ? 1 : 0))) throw new Error(`${name} is not where her skeleton is`);
  return required(required(node.getMesh(), name).listPrimitives()[0], `${name} part`);
}

function valuesOf(part: Primitive, semantic: string): Accessor {
  return required(part.getAttribute(semantic), semantic);
}

function pointsOf(part: Primitive, semantic: string): readonly Vector3[] {
  const values: Accessor = valuesOf(part, semantic);
  return Array.from({ length: values.getCount() }, (_: unknown, index: number): Vector3 => new Vector3().fromArray(values.getElement(index, [])));
}

function jointsOf(node: Node): readonly string[] {
  return required(node.getSkin(), 'skin').listJoints().map((joint: Node): string => joint.getName());
}

function reworked(document: Document, { piece, material, room }: HoodPlan): void {
  const part: Primitive = partOf(document, piece);
  const joints: readonly string[] = jointsOf(nodeOf(document, piece));
  const follow: (at: Vector3) => Shares = turning(wornShares(facesOf(garments(document, [piece], material))));
  const [position, normal, held, shared]: readonly [Accessor, Accessor, Accessor, Accessor] = [valuesOf(part, 'POSITION'), valuesOf(part, 'NORMAL'), valuesOf(part, 'JOINTS_0'), valuesOf(part, 'WEIGHTS_0')];
  const normals: readonly Vector3[] = pointsOf(part, 'NORMAL');
  for (const [index, at] of pointsOf(part, 'POSITION').entries()) {
    const pulls: readonly (readonly [string, number])[] = strongest(follow(at));
    position.setElement(index, reshaped(at, room).toArray());
    normal.setElement(index, facing(at, required(normals[index], 'normal'), room).toArray());
    held.setElement(index, [...seated(joints, pulls)]);
    shared.setElement(index, [...byteWeights(CONFIG.slots.map((slot: number): number => pulls[slot]?.[1] ?? 0))]);
  }
}

function keepOnly(document: Document, names: readonly string[]): void {
  for (const node of document.getRoot().listNodes()) {
    if (node.getMesh() === null || names.includes(node.getName())) continue;
    node.getMesh()?.dispose();
    node.dispose();
  }
}

function dropped(document: Document, name: string): void {
  const node: Node | undefined = document.getRoot().listNodes().find((candidate: Node): boolean => candidate.getName() === name);
  const mesh: Mesh | null = node?.getMesh() ?? null;
  for (const part of mesh?.listPrimitives() ?? []) {
    for (const accessor of [part.getIndices(), ...part.listAttributes()]) accessor?.dispose();
    part.dispose();
  }
  mesh?.dispose();
  node?.dispose();
}

function combed(document: Document, faces: readonly (readonly WornFace[])[]): string {
  dropped(document, CONFIG.under);
  const buffer: GltfBuffer = required(document.getRoot().listBuffers()[0], 'buffer');
  const crown: Node = nodeOf(document, CONFIG.crown);
  const source: Primitive = partOf(document, CONFIG.crown);
  const order: Accessor = required(source.getIndices(), 'indices');
  const { kept, places, indices } = hairUnder({ points: pointsOf(source, 'POSITION'), indices: Array.from({ length: order.getCount() }, (_: unknown, slot: number): number => order.getScalar(slot)) }, faces.map(soupOf));
  const head: number = jointIn(jointsOf(crown), CONFIG.head);
  const part: Primitive = document.createPrimitive().setMaterial(source.getMaterial())
    .setIndices(document.createAccessor().setType('SCALAR').setArray(Uint16Array.from(indices)).setBuffer(buffer));
  for (const name of source.listSemantics()) {
    const from: Accessor = valuesOf(source, name);
    const made: Accessor = document.createAccessor().setType(from.getType()).setArray(blank(from.getArray(), kept.length * from.getElementSize())).setNormalized(from.getNormalized()).setBuffer(buffer);
    for (const [index, corner] of kept.entries()) {
      if (name === 'POSITION') made.setElement(index, required(places[index], 'place').toArray());
      else if (name === 'JOINTS_0') made.setElement(index, [head, 0, 0, 0]);
      else if (name === 'WEIGHTS_0') made.setElement(index, [1, 0, 0, 0]);
      else made.setElement(index, from.getElement(corner, []));
    }
    part.setAttribute(name, made);
  }
  const node: Node = document.createNode(CONFIG.under).setMesh(document.createMesh(CONFIG.under).addPrimitive(part)).setSkin(crown.getSkin());
  required(crown.getParentNode() ?? document.getRoot().listScenes()[0], 'parent').addChild(node);
  return `${CONFIG.under}: ${kept.length} points, ${indices.length / 3} triangles`;
}

function size(path: string): number {
  return Math.round(statSync(path).size / 1024);
}

async function main(): Promise<void> {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const io: NodeIO = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const [hoods, body]: readonly [Document, Document] = await Promise.all([io.read(CONFIG.wardrobe), io.read(CONFIG.body)]);
  for (const plan of HOODS) reworked(hoods, plan);
  const report: string = combed(body, HOODS.map(({ piece, material }: HoodPlan): readonly WornFace[] => facesOf(garments(hoods, [piece], material))));
  keepOnly(hoods, HOODS.map(({ piece }: HoodPlan): string => piece));
  await hoods.transform(prune(), dedup({ propertyTypes: [PropertyType.ACCESSOR] }));
  compress(hoods);
  compress(body);
  const before: number = size(CONFIG.body);
  await Promise.all([io.write(CONFIG.out, hoods), io.write(CONFIG.body, body)]);
  process.stdout.write(`${report}\nWrote ${CONFIG.out}: ${size(CONFIG.out)} KB\nRebuilt ${CONFIG.body}: ${before} KB -> ${size(CONFIG.body)} KB\n`);
}

if (import.meta.main) await main();
