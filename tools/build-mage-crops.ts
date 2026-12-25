import type { Accessor, Buffer as GltfBuffer, Document, Material, Node, Primitive } from '@gltf-transform/core';
import { NodeIO, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { statSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { smooth } from './mage-cloth-shape.ts';
import { cropOf, tucked, type Crop, type Reach } from './mage-crop-shape.ts';
import { lapOver, skirtShares, type Lap } from './mage-lap.ts';
import { openEdges, placesOf } from './mage-piping-shape.ts';
import { mended, sealed } from './mage-seal-shape.ts';
import { blank, blended, byteWeights, compress, evened, facesOf, garments, seated, strongest, wornShares, type Shares } from './mage-worn-parts.ts';

const CONFIG = {
  wardrobe: 'public/models/wear/mage/wardrobe.glb',
  out: 'public/models/wear/mage/crops.glb',
  shorts: 'Mage_Woven_Legs',
  stomach: 'Mage_Plate_Royal_Under',
  legs: ['Mage_Leather_Legs', 'Mage_Woven_Boots'],
  trim: 'trim',
  trimRoughness: 0.56,
  lined: 'cloth',
  middle: 0.03,
  sides: { back: -0.06, front: 0.015 },
} as const;

const TOP: Reach = { low: 1, high: 2 };
const BELT: Reach = { low: 0.92, high: 0.95 };
const WAIST: Reach = { low: 0.92, high: 2 };
const HEM: Reach = { low: 0.7, high: 0.8 };
const WHOLE: Reach = { low: 0, high: 2 };
const OVER_SHORTS: Settling = { down: 0.007, out: 1.022 };
const BEHIND_BELT: Tuck = { from: 0.945, to: 0.924 };
const OVER_SKIN: Reach = { low: 0.87, high: 0.91 };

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
  readonly follows?: Reach;
  readonly laps?: boolean;
  readonly mends?: boolean;
}

interface CropPiece {
  readonly piece: string;
  readonly parts: readonly CropPart[];
}

const STOMACH: CropPart = { from: CONFIG.stomach, material: 'skin', reach: WAIST, tuck: BEHIND_BELT };
const SKIRT_BELT: CropPart = { from: 'Mage_Plate_Royal_Trim', material: 'trim', reach: BELT, follows: OVER_SKIN };
const SNUG_BELT: CropPart = { ...SKIRT_BELT, settle: OVER_SHORTS };
const SKIRT_HEM: CropPart = { from: 'Mage_Plate_Royal_Trim', material: 'trim', reach: HEM, laps: true };
const SKIRT: CropPart = { from: 'Mage_Plate_Royal_Skirt', material: 'cloth', reach: WHOLE, follows: OVER_SKIN, laps: true };

const CROPS: readonly CropPiece[] = [
  { piece: 'Mage_Crop_Cloth', parts: [{ from: 'Mage_Robe_Gala_Body', material: 'cloth', reach: TOP }, STOMACH] },
  { piece: 'Mage_Crop_Cloth_Trim', parts: [{ from: 'Mage_Robe_Gala_Trim', material: 'trim', reach: TOP }, SNUG_BELT] },
  { piece: 'Mage_Crop_Leather', parts: [{ from: 'Mage_Leather_Open_Body', material: 'leather', reach: TOP }, STOMACH] },
  { piece: 'Mage_Crop_Leather_Trim', parts: [{ from: 'Mage_Leather_Open_Trim', material: 'leather', reach: TOP }, { ...SNUG_BELT, worn: 'leather' }] },
  { piece: 'Mage_Crop_Mail', parts: [{ from: 'Mage_Leather_Open_Body', material: 'leather', reach: TOP, worn: 'mail' }, STOMACH] },
  { piece: 'Mage_Crop_Plate', parts: [{ from: 'Mage_Plate_Royal_Armor', material: 'citadel_steel', reach: TOP, worn: 'plate' }, STOMACH] },
  { piece: 'Mage_Crop_Plate_Trim', parts: [{ from: 'Mage_Plate_Royal_Trim', material: 'trim', reach: TOP }, SNUG_BELT] },
  { piece: 'Mage_Mini_Cloth', parts: [SKIRT] },
  { piece: 'Mage_Mini_Cloth_Trim', parts: [{ from: 'Mage_Robe_Gala_Trim', material: 'trim', reach: TOP }, SKIRT_BELT, SKIRT_HEM] },
  { piece: 'Mage_Mini_Plate', parts: [{ from: 'Mage_Plate_Royal_Armor', material: 'citadel_steel', reach: WHOLE }, STOMACH] },
  { piece: 'Mage_Mini_Plate_Trim', parts: [{ from: 'Mage_Plate_Royal_Trim', material: 'trim', reach: TOP }, SKIRT_BELT, SKIRT_HEM] },
  { piece: 'Mage_Plate_Royal_Skirt', parts: [SKIRT] },
  { piece: 'Mage_Citadel_Inlay', parts: [{ from: 'Mage_Citadel_Inlay', material: 'Mage_Citadel_Inlay_metal', reach: WHOLE }] },
  { piece: 'Mage_Citadel_Belt', parts: [{ from: 'Mage_Citadel_Belt', material: 'Mage_Citadel_Belt_metal', reach: WHOLE }] },
  { piece: 'Mage_High_Shorts', parts: [{ from: 'Mage_Leather_Legs', material: 'onyx_satin', reach: WHOLE, mends: true }, { from: 'Mage_Leather_Legs', material: 'skin', reach: WHOLE, mends: true }] },
  { piece: 'Mage_High_Shorts_Trim', parts: [{ from: 'Mage_Leather_Legs_Trim', material: 'leather', reach: WHOLE }] },
  { piece: 'Mage_Gyre_Buckle', parts: [{ from: 'Mage_Gyre_Buckle', material: 'Mage_Gyre_Buckle_metal', reach: WHOLE }] },
];

function required<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new Error(`Missing ${what}`);
  return value;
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
  const short: Crop = cropOf(points.map((point: Vector3): number => point.y), Array.from({ length: order.getCount() }, (_: unknown, index: number): number => order.getScalar(index)), reach);
  const at = (corner: number): Vector3 => required(points[short.kept[corner] ?? -1], 'corner');
  const positions: readonly number[] = short.kept.flatMap((_: number, corner: number): readonly number[] => at(corner).toArray());
  const crop: Crop = tuck === undefined ? short : { kept: short.kept, order: sealed({ positions, indices: short.order }) };
  const low: readonly (readonly [number, number])[] = tuck === undefined ? [] : openEdges({ positions, indices: crop.order })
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

function repaired(document: Document, buffer: GltfBuffer, part: Primitive, world: Matrix4): void {
  const position: Accessor = required(part.getAttribute('POSITION'), 'positions');
  const order: Accessor = required(part.getIndices(), 'indices');
  const back: Matrix4 = world.clone().invert();
  const { positions, indices } = mended({
    positions: Array.from({ length: position.getCount() }, (_: unknown, corner: number): readonly number[] => new Vector3().fromArray(position.getElement(corner, [])).applyMatrix4(world).toArray()).flat(),
    indices: Array.from({ length: order.getCount() }, (_: unknown, slot: number): number => order.getScalar(slot)),
  });
  const first: Map<string, number> = new Map<string, number>();
  for (const [corner, place] of placesOf(positions).entries()) {
    const met: number = first.get(place) ?? corner;
    first.set(place, met);
    position.setElement(corner, new Vector3().fromArray(positions, corner * 3).applyMatrix4(back).toArray());
    for (const semantic of ['JOINTS_0', 'WEIGHTS_0']) {
      const pulls: Accessor = required(part.getAttribute(semantic), semantic);
      pulls.setElement(corner, pulls.getElement(met, []));
    }
  }
  part.setIndices(document.createAccessor().setType('SCALAR').setArray(Uint16Array.from(indices)).setBuffer(buffer));
}

function settled(position: Accessor, { down, out }: Settling): void {
  const points: readonly Vector3[] = Array.from({ length: position.getCount() }, (_: unknown, index: number): Vector3 => new Vector3().fromArray(position.getElement(index, [])));
  const depths: readonly number[] = points.map((point: Vector3): number => point.z);
  const centre: number = (Math.min(...depths) + Math.max(...depths)) / 2;
  for (const [index, point] of points.entries()) position.setElement(index, [point.x * out, point.y - down, centre + (point.z - centre) * out]);
}

function followed(document: Document, buffer: GltfBuffer, part: Primitive, world: Matrix4, joints: readonly string[], holdAt: (own: Shares, at: Vector3) => Shares): void {
  const [position, held, shared]: readonly [Accessor, Accessor, Accessor] = [required(part.getAttribute('POSITION'), 'positions'), required(part.getAttribute('JOINTS_0'), 'joints'), required(part.getAttribute('WEIGHTS_0'), 'weights')];
  const ownAt = (index: number): Shares => {
    const weights: readonly number[] = shared.getElement(index, []);
    return new Map<string, number>(held.getElement(index, []).flatMap((joint: number, slot: number): readonly (readonly [string, number])[] => ((weights[slot] ?? 0) > 0 ? [[required(joints[joint], 'joint'), weights[slot] ?? 0]] : [])));
  };
  const pulls: readonly (readonly (readonly [string, number])[])[] = Array.from({ length: position.getCount() }, (_: unknown, index: number): readonly (readonly [string, number])[] => {
    return strongest(holdAt(ownAt(index), new Vector3().fromArray(position.getElement(index, [])).applyMatrix4(world)));
  });
  const slots: readonly number[] = [0, 1, 2, 3];
  const values: Readonly<Record<'JOINTS_0' | 'WEIGHTS_0', readonly number[]>> = {
    JOINTS_0: pulls.flatMap((shares: readonly (readonly [string, number])[]): readonly number[] => seated(joints, shares)),
    WEIGHTS_0: pulls.flatMap((shares: readonly (readonly [string, number])[]): readonly number[] => byteWeights(slots.map((slot: number): number => shares[slot]?.[1] ?? 0))),
  };
  for (const [semantic, source] of [['JOINTS_0', held], ['WEIGHTS_0', shared]] as const) {
    const made: Accessor = document.createAccessor().setType('VEC4').setArray(blank(source.getArray(), values[semantic].length)).setNormalized(source.getNormalized()).setBuffer(buffer);
    for (let index: number = 0; index < pulls.length; index += 1) made.setElement(index, values[semantic].slice(index * slots.length, (index + 1) * slots.length));
    part.setAttribute(semantic, made);
  }
}

function cut(document: Document, { piece, parts }: CropPiece, under: (at: Vector3) => Shares, lap: Lap): string {
  const root = document.getRoot();
  const buffer: GltfBuffer = required(root.listBuffers()[0], 'buffer');
  const nodeOf = (name: string): Node => required(root.listNodes().find((node: Node): boolean => node.getName() === name), name);
  const model: Node = nodeOf(required(parts[0], piece).from);
  const mesh = document.createMesh(piece);
  let triangles: number = 0;
  for (const plan of parts) {
    const { from, material, worn, settle, follows, laps = false, mends = false } = plan;
    const node: Node = nodeOf(from);
    if (node.getMatrix().some((value: number, at: number): boolean => value !== model.getMatrix()[at])) throw new Error(`${from} is placed apart from ${model.getName()}`);
    const look: Material = required(root.listMaterials().find((candidate: Material): boolean => candidate.getName() === (worn ?? material)), worn ?? material);
    const source: Primitive = required(required(node.getMesh(), from).listPrimitives().find((part: Primitive): boolean => part.getMaterial()?.getName() === material), `${from} ${material}`);
    const part: Primitive = cropped(document, buffer, source, new Matrix4().fromArray(node.getWorldMatrix()), plan, look);
    if (mends) repaired(document, buffer, part, new Matrix4().fromArray(node.getWorldMatrix()));
    const corners: number = required(part.getIndices(), 'indices').getCount();
    if (corners === 0) throw new Error(`${piece} keeps nothing of ${from}`);
    if (settle !== undefined) settled(required(part.getAttribute('POSITION'), 'positions'), settle);
    if (follows !== undefined || laps) {
      followed(document, buffer, part, new Matrix4().fromArray(node.getWorldMatrix()), required(model.getSkin(), 'skin').listJoints().map((joint: Node): string => joint.getName()), (own: Shares, at: Vector3): Shares => {
        const share: number = follows === undefined ? 0 : smooth(follows.low, follows.high, at.y);
        const swung: Shares = laps ? blended(lap(own, at), skirtShares(at), smooth(CONFIG.sides.back, CONFIG.sides.front, at.z)) : own;
        return share === 0 ? swung : blended(swung, under(at), share);
      });
    }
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
  const under: (at: Vector3) => Shares = evened(wornShares([...facesOf(garments(document, [CONFIG.shorts], 'cloth')), ...facesOf(garments(document, [CONFIG.stomach], 'skin'))]), CONFIG.middle);
  const lap: Lap = lapOver(facesOf(garments(document, CONFIG.legs, 'skin')));
  const report: readonly string[] = CROPS.map((piece: CropPiece): string => cut(document, piece, under, lap));
  for (const node of whole) {
    node.getMesh()?.dispose();
    node.dispose();
  }
  const lookOf = (name: string): Material => required(document.getRoot().listMaterials().find((material: Material): boolean => material.getName() === name), name);
  lookOf(CONFIG.trim).setRoughnessFactor(CONFIG.trimRoughness);
  lookOf(CONFIG.lined).setDoubleSided(true);
  await document.transform(prune(), dedup({ propertyTypes: [PropertyType.ACCESSOR] }));
  compress(document);
  await io.write(CONFIG.out, document);
  process.stdout.write(`${report.join('\n')}\nWrote ${CONFIG.out}: ${Math.round(statSync(CONFIG.out).size / 1024)} KB\n`);
}

if (import.meta.main) await main();
