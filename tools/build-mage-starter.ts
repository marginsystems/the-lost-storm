import type { Accessor, Buffer as GltfBuffer, Document, Material, Node, Primitive, Skin } from '@gltf-transform/core';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { statSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { smooth } from './mage-cloth-shape.ts';
import { cropOf, type Crop } from './mage-crop-shape.ts';
import { pipingAlong, type Piping, type PipingPlan } from './mage-piping-shape.ts';
import { compress, primitiveOf, type Skinned } from './mage-worn-parts.ts';
import { trimMageTop } from './trim-mage-top.ts';

const CONFIG = {
  outfit: 'public/models/wear/mage/default.glb',
  crops: 'public/models/wear/mage/crops.glb',
  wardrobe: 'public/models/wear/mage/wardrobe.glb',
  gold: 'storm_filigree',
  satin: 'midnight_satin',
  skin: 'skin',
  underBust: 1.036,
  beltTop: 0.95,
  legOpening: 0.7995,
  edge: 0.003,
  legTriangles: 5200,
  legError: 0.004,
} as const;

const REPLACED: ReadonlySet<string> = new Set<string>(['Mage_Leggings', 'Mage_Halter', 'Mage_Shorts']);
const BUST = { low: 1.035, full: 1.128, high: 1.19, ease: 0.015 } as const;
const UNDER_BUST: PipingPlan = { half: 0.0042, out: 0.0026, keep: (at: Vector3): boolean => at.y < CONFIG.underBust + CONFIG.edge };
const LEG_OPENING: PipingPlan = { half: 0.0036, out: 0.0024, keep: (at: Vector3): boolean => at.y < CONFIG.legOpening };

interface Piece {
  readonly name: string;
  readonly parts: readonly Skinned[];
}

function required<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new Error(`Missing ${what}`);
  return value;
}

function nodeOf(document: Document, name: string): Node {
  return required(document.getRoot().listNodes().find((node: Node): boolean => node.getName() === name), name);
}

function partOf(node: Node, material: string): Primitive {
  return required(required(node.getMesh(), node.getName()).listPrimitives().find((part: Primitive): boolean => part.getMaterial()?.getName() === material), `${node.getName()} ${material}`);
}

function valuesOf(accessor: Accessor | null, fallback: readonly number[], count: number): number[] {
  return Array.from({ length: count }, (_: unknown, index: number): readonly number[] => accessor?.getElement(index, []) ?? fallback).flat();
}

function skinnedOf(node: Node, part: Primitive, material: string, joints: readonly string[]): Skinned {
  const world: Matrix4 = new Matrix4().fromArray(node.getWorldMatrix());
  const names: readonly string[] = required(node.getSkin(), `${node.getName()} skin`).listJoints().map((joint: Node): string => joint.getName());
  const position: Accessor = required(part.getAttribute('POSITION'), 'positions');
  const order: Accessor = required(part.getIndices(), 'indices');
  const count: number = position.getCount();
  const weights: number[] = valuesOf(part.getAttribute('WEIGHTS_0'), [1, 0, 0, 0], count);
  const jointOf = (which: number, at: number): number => {
    if ((weights[at] ?? 0) === 0) return 0;
    const index: number = joints.indexOf(names[which] ?? '');
    if (index < 0) throw new Error(`No joint ${names[which] ?? which}`);
    return index;
  };
  return {
    material,
    positions: Array.from({ length: count }, (_: unknown, index: number): readonly number[] => new Vector3().fromArray(position.getElement(index, [])).applyMatrix4(world).toArray()).flat(),
    normals: valuesOf(part.getAttribute('NORMAL'), [0, 1, 0], count),
    uvs: valuesOf(part.getAttribute('TEXCOORD_0'), [0, 0], count),
    indices: Array.from({ length: order.getCount() }, (_: unknown, index: number): number => order.getScalar(index)),
    joints: valuesOf(part.getAttribute('JOINTS_0'), [0, 0, 0, 0], count).map(jointOf),
    weights,
  };
}

function picked(part: Skinned, kept: readonly number[], indices: readonly number[]): Skinned {
  const from = (values: readonly number[], size: number): number[] => kept.flatMap((index: number): readonly number[] => values.slice(index * size, (index + 1) * size));
  return { material: part.material, positions: from(part.positions, 3), normals: from(part.normals, 3), uvs: from(part.uvs, 2), indices: [...indices], joints: from(part.joints, 4), weights: from(part.weights, 4) };
}

function below(part: Skinned, high: number): Skinned {
  const heights: readonly number[] = part.positions.filter((_: number, at: number): boolean => at % 3 === 1);
  const crop: Crop = cropOf(heights, part.indices, { low: Number.NEGATIVE_INFINITY, high });
  return picked(part, crop.kept, crop.order);
}

function lighter(part: Skinned, triangles: number, error: number): Skinned {
  const [order] = MeshoptSimplifier.simplify(Uint32Array.from(part.indices), Float32Array.from(part.positions), 3, triangles * 3, error, ['LockBorder']);
  return below({ ...part, indices: [...order] }, Number.POSITIVE_INFINITY);
}

function piped(part: Skinned, plan: PipingPlan): Skinned {
  const piping: Piping = pipingAlong(part, plan);
  if (piping.indices.length === 0) throw new Error('No open edge to pipe');
  return { ...picked(part, piping.from, piping.indices), material: CONFIG.gold, positions: [...piping.positions], normals: [...piping.normals] };
}

function joined(first: Skinned, second: Skinned): Skinned {
  const start: number = first.positions.length / 3;
  return {
    material: first.material,
    positions: [...first.positions, ...second.positions],
    normals: [...first.normals, ...second.normals],
    uvs: [...first.uvs, ...second.uvs],
    indices: [...first.indices, ...second.indices.map((index: number): number => start + index)],
    joints: [...first.joints, ...second.joints],
    weights: [...first.weights, ...second.weights],
  };
}

function easeAt(y: number): number {
  return 1 + BUST.ease * smooth(BUST.low, BUST.full, y) * (1 - smooth(BUST.full, BUST.high, y));
}

function eased(part: Skinned): Skinned {
  return { ...part, positions: part.positions.map((value: number, at: number): number => (at % 3 === 1 ? value : value * easeAt(part.positions[at - (at % 3) + 1] ?? 0))) };
}

function halter(outfit: Document, skin: Skin, joints: readonly string[]): Skinned {
  const top: Node = nodeOf(outfit, 'Mage_Top');
  const source: Primitive = partOf(top, 'outfit');
  const order: Accessor = required(source.getIndices(), 'indices');
  const world: readonly number[] = top.getWorldMatrix();
  const height: number = (CONFIG.underBust - (world[13] ?? 0)) / (world[5] ?? 1);
  const cut: Primitive = trimMageTop(outfit, source, Array.from({ length: order.getCount() }, (_: unknown, index: number): number => order.getScalar(index)), skin, height);
  const cropped: Skinned = eased(skinnedOf(top, cut, 'outfit', joints));
  cut.dispose();
  return cropped;
}

function pieces(outfit: Document, crops: Document, wardrobe: Document, skin: Skin): readonly Piece[] {
  const joints: readonly string[] = skin.listJoints().map((joint: Node): string => joint.getName());
  const top: Skinned = halter(outfit, skin, joints);
  const waist: Node = nodeOf(crops, 'Mage_Crop_Cloth');
  const edges: Node = nodeOf(crops, 'Mage_Crop_Cloth_Trim');
  const belts: readonly Skinned[] = required(edges.getMesh(), 'edges').listPrimitives().map((part: Primitive): Skinned => below(skinnedOf(edges, part, CONFIG.gold, joints), CONFIG.beltTop));
  const belt: Skinned = required(belts.find((part: Skinned): boolean => part.indices.length > 0), 'belt');
  const legs: Node = nodeOf(wardrobe, 'Mage_Woven_Legs');
  const satin: Skinned = skinnedOf(legs, partOf(legs, 'cloth'), CONFIG.satin, joints);
  return [
    { name: 'Mage_Halter', parts: [top, skinnedOf(waist, partOf(waist, CONFIG.skin), CONFIG.skin, joints), joined(piped(top, UNDER_BUST), belt)] },
    { name: 'Mage_Shorts', parts: [satin, lighter(skinnedOf(legs, partOf(legs, CONFIG.skin), CONFIG.skin, joints), CONFIG.legTriangles, CONFIG.legError), piped(satin, LEG_OPENING)] },
  ];
}

async function main(): Promise<void> {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  const io: NodeIO = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const [outfit, crops, wardrobe] = await Promise.all([io.read(CONFIG.outfit), io.read(CONFIG.crops), io.read(CONFIG.wardrobe)]);
  const root = outfit.getRoot();
  const buffer: GltfBuffer = required(root.listBuffers()[0], 'buffer');
  const scene = required(root.listScenes()[0], 'scene');
  const skin: Skin = required(nodeOf(outfit, 'Mage_Top').getSkin(), 'skin');
  const materials: ReadonlyMap<string, Material> = new Map(root.listMaterials().map((material: Material): [string, Material] => [material.getName(), material]));
  const made: readonly Piece[] = pieces(outfit, crops, wardrobe, skin);
  for (const node of root.listNodes().filter((candidate: Node): boolean => REPLACED.has(candidate.getName()))) {
    node.getMesh()?.dispose();
    node.dispose();
  }
  const report: readonly string[] = made.map(({ name, parts }: Piece): string => {
    const mesh = outfit.createMesh(name);
    for (const part of parts) mesh.addPrimitive(primitiveOf(outfit, buffer, part, required(materials.get(part.material), part.material)));
    scene.addChild(outfit.createNode(name).setMesh(mesh).setSkin(skin));
    return `${name}: ${parts.map((part: Skinned): string => `${part.material} ${part.indices.length / 3}`).join(', ')} triangles`;
  });
  await outfit.transform(prune({ keepLeaves: true }));
  compress(outfit);
  await io.write(CONFIG.outfit, outfit);
  process.stdout.write(`${report.join('\n')}\nWrote ${CONFIG.outfit}: ${Math.round(statSync(CONFIG.outfit).size / 1024)} KB\n`);
}

if (import.meta.main) await main();
