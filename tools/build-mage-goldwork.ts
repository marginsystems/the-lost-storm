import { NodeIO } from '@gltf-transform/core';
import type { Document, Material, Mesh, Node, Primitive } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { Vector3 } from 'three';
import type { ClothPart } from './mage-cloth-shape.ts';
import { girdle, isBezel, ornaments, underband, type Cut } from './mage-goldwork.ts';
import { dressMaterials, type Textile } from './mage-textiles.ts';
import { compress, facesOf, garments, held, joined, jointIn, primitiveOf, required, soupOf, wornShares, type Skinned, type WornFace } from './mage-worn-parts.ts';

const OUTFIT = {
  first: 'public/models/wear/mage/default.glb',
  crops: 'public/models/wear/mage/crops.glb',
  halter: 'Mage_Halter',
  shorts: 'Mage_Shorts',
  satin: 'midnight_satin',
  gold: 'storm_filigree',
  wire: 'dawn_wire',
  inset: 'dawn_inlay',
  jewel: 'dawn_crystal',
} as const;

const STARTER: Readonly<Record<string, Textile>> = { storm_filigree: 'brass', midnight_satin: 'satin', leather: 'leather', skin: 'skin' };
const ARMOUR: Readonly<Record<string, Textile>> = {
  cloth: 'twill', leather: 'leather', mail: 'mail', plate: 'brass', trim: 'brass', skin: 'skin', citadel_steel: 'brass', onyx_satin: 'satin',
  Mage_Citadel_Inlay_metal: 'brass', Mage_Citadel_Belt_metal: 'brass', Mage_Gyre_Buckle_metal: 'brass',
};
const TRIM: Readonly<Record<string, Textile>> = { dawn_wire: 'brass', dawn_inlay: 'satin', dawn_crystal: 'patent' };

interface Pattern {
  readonly name: string;
  readonly base: string;
  readonly cut: Cut;
  readonly belt?: string;
}

const FIRST: readonly Pattern[] = [
  { name: OUTFIT.halter, base: 'outfit', cut: 'halter', belt: OUTFIT.halter },
  { name: OUTFIT.shorts, base: OUTFIT.satin, cut: 'shorts' },
];

const CROPS: readonly Pattern[] = [
  { name: 'Mage_Crop_Cloth', base: 'cloth', cut: 'cloth', belt: 'Mage_Crop_Cloth_Trim' },
  { name: 'Mage_Crop_Leather', base: 'leather', cut: 'leather', belt: 'Mage_Crop_Leather_Trim' },
  { name: 'Mage_Crop_Mail', base: 'mail', cut: 'mail' },
  { name: 'Mage_Crop_Plate', base: 'plate', cut: 'plate', belt: 'Mage_Crop_Plate_Trim' },
];

function mount(document: Document, name: string, parts: readonly ClothPart[], faces: readonly WornFace[], materials: ReadonlyMap<string, Material>): void {
  const root = document.getRoot();
  const buffer = required(root.listBuffers()[0], 'buffer');
  const node = required(root.listNodes().find((entry: Node): boolean => entry.getName() === name), name);
  const mesh: Mesh = required(node.getMesh(), name);
  const joints: string[] = required(node.getSkin(), 'skin').listJoints().map((joint: Node): string => joint.getName());
  const follow = wornShares(faces);
  for (const key of new Set(parts.map((part: ClothPart): string => part.material))) {
    const fitted = joined(key, parts.filter((part: ClothPart): boolean => part.material === key).map((part: ClothPart): Skinned => {
      const rigid: boolean = key === OUTFIT.jewel || isBezel(part);
      const centre = new Vector3();
      if (rigid) for (let at: number = 0; at < part.positions.length; at += 3) centre.add(new Vector3().fromArray(part.positions, at));
      const pin = rigid ? follow(centre.multiplyScalar(3 / part.positions.length)) : null;
      return held(part, pin === null ? follow : () => pin, (bone: string): number => jointIn(joints, bone));
    }));
    mesh.addPrimitive(primitiveOf(document, buffer, fitted, required(materials.get(key), key)));
  }
}

function hardware(document: Document, first: boolean): Map<string, Material> {
  const root = document.getRoot();
  const old = new Set(root.listMaterials().filter((entry: Material): boolean => Object.hasOwn(TRIM, entry.getName())));
  for (const mesh of root.listMeshes()) {
    for (const part of mesh.listPrimitives().filter((piece: Primitive): boolean => old.has(required(piece.getMaterial(), 'material')))) {
      mesh.removePrimitive(part);
      part.dispose();
    }
  }
  for (const entry of old) entry.dispose();
  document.createMaterial(OUTFIT.wire).setExtras({ fixedTrim: true }).setBaseColorFactor(first ? [0.98, 0.6, 0.22, 1] : [1, 0.84, 0.52, 1]).setMetallicFactor(0.54).setDoubleSided(true);
  document.createMaterial(OUTFIT.inset).setBaseColorFactor(first ? [0.185, 0.014, 0.041, 1] : [0.16, 0.17, 0.22, 1]).setMetallicFactor(0).setDoubleSided(true);
  document.createMaterial(OUTFIT.jewel).setExtras({ fixedTrim: true }).setBaseColorFactor([0.013, 0.34, 0.43, 1]).setMetallicFactor(0.16).setEmissiveFactor([0.002, 0.05, 0.07]);
  return new Map(root.listMaterials().map((entry: Material): [string, Material] => [entry.getName(), entry]));
}

async function embellish(io: NodeIO, path: string, patterns: readonly Pattern[], shorts: readonly WornFace[]): Promise<void> {
  const document = await io.read(path);
  const first: boolean = path === OUTFIT.first;
  const materials: ReadonlyMap<string, Material> = hardware(document, first);
  for (const { name, base, cut, belt } of patterns) {
    const seam = facesOf(garments(document, [name], base));
    const details = ornaments(soupOf(seam), cut);
    if (cut === 'halter') {
      const stomach = facesOf(garments(document, [name], 'skin'));
      details.push(...underband(soupOf(stomach)));
      mount(document, name, details, [...seam, ...stomach], materials);
    } else mount(document, name, details, seam, materials);
    if (belt !== undefined) {
      const waist = facesOf(garments(document, [belt], first ? OUTFIT.gold : cut === 'leather' ? 'leather' : 'trim'));
      mount(document, belt, girdle(soupOf(waist), soupOf(shorts)), [...waist, ...shorts], materials);
    }
  }
  await dressMaterials(document, materials, { ...(first ? STARTER : ARMOUR), ...TRIM });
  await document.transform(prune({ keepLeaves: true }));
  compress(document);
  await io.write(path, document);
}

async function main(): Promise<void> {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const io: NodeIO = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const shorts = facesOf(garments(await io.read(OUTFIT.first), [OUTFIT.shorts], OUTFIT.satin));
  await Promise.all([embellish(io, OUTFIT.first, FIRST, shorts), embellish(io, OUTFIT.crops, CROPS, shorts)]);
}

if (import.meta.main) await main();
