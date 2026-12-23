import type { Accessor, Buffer as GltfBuffer, Document, Material, Node, Primitive } from '@gltf-transform/core';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { statSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { cropOf, tucked, type Crop, type Reach } from './mage-crop-shape.ts';
import { openEdges } from './mage-piping-shape.ts';
import { compress } from './mage-worn-parts.ts';

const CONFIG = {
  wardrobe: 'public/models/wear/mage/wardrobe.glb',
  out: 'public/models/wear/mage/crops.glb',
} as const;

const TOP: Reach = { low: 1, high: 2 };
const BELT: Reach = { low: 0.92, high: 0.95 };
const WAIST: Reach = { low: 0.92, high: 2 };
const HEM: Reach = { low: 0.7, high: 0.8 };
const WHOLE: Reach = { low: 0, high: 2 };
const OVER_SHORTS: Settling = { down: 0.007, out: 1.02 };
const BEHIND_BELT: Tuck = { from: 0.945, to: 0.924 };

type Values = Float32Array | Uint32Array | Uint16Array | Int16Array | Uint8Array | Int8Array;

interface Settling {
  readonly down: number;
  readonly out: number;
}

interface Tuck {
  readonly from: number;
  readonly to: number;
}

interface CropPart {
  readonly from: string;
  readonly material: string;
  readonly reach: Reach;
  readonly worn?: string;
  readonly settle?: Settling;
  readonly tuck?: Tuck;
}

interface CropPiece {
  readonly piece: string;
  readonly parts: readonly CropPart[];
}

const STOMACH: CropPart = { from: 'Mage_Plate_Royal_Under', material: 'skin', reach: WAIST, tuck: BEHIND_BELT };
const SKIRT_BELT: CropPart = { from: 'Mage_Plate_Royal_Trim', material: 'trim', reach: BELT };
const SNUG_BELT: CropPart = { ...SKIRT_BELT, settle: OVER_SHORTS };

const CROPS: readonly CropPiece[] = [
  { piece: 'Mage_Crop_Cloth', parts: [{ from: 'Mage_Robe_Gala_Body', material: 'cloth', reach: TOP }, STOMACH] },
  { piece: 'Mage_Crop_Cloth_Trim', parts: [{ from: 'Mage_Robe_Gala_Trim', material: 'trim', reach: TOP }, SNUG_BELT] },
  { piece: 'Mage_Crop_Leather', parts: [{ from: 'Mage_Leather_Open_Body', material: 'leather', reach: TOP }, STOMACH] },
  { piece: 'Mage_Crop_Leather_Trim', parts: [{ from: 'Mage_Leather_Open_Trim', material: 'leather', reach: TOP }, { ...SNUG_BELT, worn: 'leather' }] },
  { piece: 'Mage_Crop_Mail', parts: [{ from: 'Mage_Leather_Open_Body', material: 'leather', reach: TOP, worn: 'mail' }, STOMACH] },
  { piece: 'Mage_Crop_Plate', parts: [{ from: 'Mage_Plate_Royal_Armor', material: 'citadel_steel', reach: TOP, worn: 'plate' }, STOMACH] },
  { piece: 'Mage_Crop_Plate_Trim', parts: [{ from: 'Mage_Plate_Royal_Trim', material: 'trim', reach: TOP }, SNUG_BELT] },
  { piece: 'Mage_Mini_Cloth', parts: [{ from: 'Mage_Plate_Royal_Skirt', material: 'cloth', reach: WHOLE }] },
  { piece: 'Mage_Mini_Cloth_Trim', parts: [{ from: 'Mage_Robe_Gala_Trim', material: 'trim', reach: TOP }, SKIRT_BELT, { from: 'Mage_Plate_Royal_Trim', material: 'trim', reach: HEM }] },
];

function required<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new Error(`Missing ${what}`);
  return value;
}

function blank(like: unknown, length: number): Values {
  if (like instanceof Float32Array) return new Float32Array(length);
  if (like instanceof Uint32Array) return new Uint32Array(length);
  if (like instanceof Uint16Array) return new Uint16Array(length);
  if (like instanceof Int16Array) return new Int16Array(length);
  if (like instanceof Uint8Array) return new Uint8Array(length);
  if (like instanceof Int8Array) return new Int8Array(length);
  throw new Error('Unsupported values');
}

function copied(document: Document, buffer: GltfBuffer, source: Accessor, kept: readonly number[]): Accessor {
  const like: unknown = source.getArray();
  const made: Accessor = document.createAccessor().setType(source.getType()).setArray(blank(like, kept.length * source.getElementSize())).setNormalized(source.getNormalized()).setBuffer(buffer);
  for (const [to, index] of kept.entries()) made.setElement(to, source.getElement(index, []));
  return made;
}

function cropped(document: Document, buffer: GltfBuffer, source: Primitive, world: Matrix4, { reach, tuck }: CropPart, material: Material): Primitive {
  const position: Accessor = required(source.getAttribute('POSITION'), 'positions');
  const order: Accessor = required(source.getIndices(), 'indices');
  const points: readonly Vector3[] = Array.from({ length: position.getCount() }, (_: unknown, index: number): Vector3 => new Vector3().fromArray(position.getElement(index, [])).applyMatrix4(world));
  const crop: Crop = cropOf(points.map((point: Vector3): number => point.y), Array.from({ length: order.getCount() }, (_: unknown, index: number): number => order.getScalar(index)), reach);
  const at = (corner: number): Vector3 => required(points[crop.kept[corner] ?? -1], 'corner');
  const low: readonly (readonly [number, number])[] = tuck === undefined ? [] : openEdges({ positions: crop.kept.flatMap((_: number, corner: number): readonly number[] => at(corner).toArray()), indices: crop.order })
    .filter((edge: readonly [number, number]): boolean => edge.every((corner: number): boolean => at(corner).y < tuck.from));
  const whole: Crop = tucked(crop, low);
  const indices: Accessor = document.createAccessor().setType('SCALAR').setArray(Uint16Array.from(whole.order)).setBuffer(buffer);
  const made: Primitive = document.createPrimitive().setMaterial(material).setIndices(indices);
  for (const name of source.listSemantics()) made.setAttribute(name, copied(document, buffer, required(source.getAttribute(name), name), whole.kept));
  if (tuck !== undefined) {
    const placed: Accessor = required(made.getAttribute('POSITION'), 'positions');
    const back: Matrix4 = world.clone().invert();
    for (let corner: number = crop.kept.length; corner < whole.kept.length; corner += 1) placed.setElement(corner, required(points[whole.kept[corner] ?? -1], 'corner').clone().setY(tuck.to).applyMatrix4(back).toArray());
  }
  return made;
}

function settled(position: Accessor, { down, out }: Settling): void {
  const points: readonly Vector3[] = Array.from({ length: position.getCount() }, (_: unknown, index: number): Vector3 => new Vector3().fromArray(position.getElement(index, [])));
  const depths: readonly number[] = points.map((point: Vector3): number => point.z);
  const centre: number = (Math.min(...depths) + Math.max(...depths)) / 2;
  for (const [index, point] of points.entries()) position.setElement(index, [point.x * out, point.y - down, centre + (point.z - centre) * out]);
}

function cut(document: Document, { piece, parts }: CropPiece): string {
  const root = document.getRoot();
  const buffer: GltfBuffer = required(root.listBuffers()[0], 'buffer');
  const nodeOf = (name: string): Node => required(root.listNodes().find((node: Node): boolean => node.getName() === name), name);
  const model: Node = nodeOf(required(parts[0], piece).from);
  const mesh = document.createMesh(piece);
  let triangles: number = 0;
  for (const plan of parts) {
    const { from, material, worn, settle } = plan;
    const node: Node = nodeOf(from);
    if (node.getMatrix().some((value: number, at: number): boolean => value !== model.getMatrix()[at])) throw new Error(`${from} is placed apart from ${model.getName()}`);
    const look: Material = required(root.listMaterials().find((candidate: Material): boolean => candidate.getName() === (worn ?? material)), worn ?? material);
    const source: Primitive = required(required(node.getMesh(), from).listPrimitives().find((part: Primitive): boolean => part.getMaterial()?.getName() === material), `${from} ${material}`);
    const part: Primitive = cropped(document, buffer, source, new Matrix4().fromArray(node.getWorldMatrix()), plan, look);
    const corners: number = required(part.getIndices(), 'indices').getCount();
    if (corners === 0) throw new Error(`${piece} keeps nothing of ${from}`);
    if (settle !== undefined) settled(required(part.getAttribute('POSITION'), 'positions'), settle);
    mesh.addPrimitive(part);
    triangles += corners / 3;
  }
  const made: Node = document.createNode(piece).setMesh(mesh).setSkin(model.getSkin()).setMatrix(model.getMatrix());
  const parent: Node | null = model.getParentNode();
  if (parent === null) required(root.listScenes()[0], 'scene').addChild(made);
  else parent.addChild(made);
  return `${piece}: ${triangles} triangles`;
}

async function main(): Promise<void> {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const io: NodeIO = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const document: Document = await io.read(CONFIG.wardrobe);
  const whole: readonly Node[] = document.getRoot().listNodes().filter((node: Node): boolean => node.getMesh() !== null);
  const report: readonly string[] = CROPS.map((piece: CropPiece): string => cut(document, piece));
  for (const node of whole) {
    node.getMesh()?.dispose();
    node.dispose();
  }
  await document.transform(prune());
  compress(document);
  await io.write(CONFIG.out, document);
  process.stdout.write(`${report.join('\n')}\nWrote ${CONFIG.out}: ${Math.round(statSync(CONFIG.out).size / 1024)} KB\n`);
}

if (import.meta.main) await main();
