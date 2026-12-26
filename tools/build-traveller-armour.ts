import type { Document, Material, Node, Skin } from '@gltf-transform/core';
import { prune } from '@gltf-transform/functions';
import { join } from 'node:path';
import type { Vector3 } from 'three';
import type { ArmourMaterial } from '../sim/content/types.ts';
import { mountOrnaments } from './build-traveller.ts';
import { dressMaterials, type Textile } from './mage-textiles.ts';
import { bareSkeleton, compress, facesOf, garments, required, soupOf, type WornFace } from './mage-worn-parts.ts';
import { modelFiles } from './model-size.ts';
import { armCraft, fitBracer, fitShortSleeve } from './traveller-arms.ts';
import { fitBelts, settle, shape } from './traveller-fit.ts';
import { fitLeg, legCraft } from './traveller-legs.ts';
import { bodySurface, prepareBody } from './fit-over.ts';
import { beltKit } from './traveller-kit.ts';
import { cuirassOf, helmCrest, tassets } from './traveller-cuirass.ts';
import { neckGuard, type Ornament } from './traveller-regalia.ts';

const OUTFITS: string = 'public/models/wear/man';
const LAYERS: Readonly<Record<string, Textile>> = {
  trim: 'brass', steel: 'brass', strap: 'leather', lining: 'twill', links: 'mail', jewel: 'patent',
};
const METAL: Readonly<Record<string, number>> = { trim: 0.56, steel: 0.54, links: 0.58 };
const OUTFIT_PARTS = [
  ['Ranger_Arms', 'Shoulders'], ['Ranger_Bracers', 'Cuffs'], ['Ranger_Legs', 'Knees'], ['Ranger_Feet', 'Boots'],
] as const;
const FRAME_PARTS = [
  ['Warden_Bracers', 'Field_Cuffs'], ['Warden_Legs', 'Field_Knees'], ['Warden_Feet', 'Field_Boots'], ['Peasant_Legs', 'Digger_Knees'],
] as const;

function base(document: Document, name: string): Node {
  return required(document.getRoot().listNodes().find((node: Node): boolean => node.getName() === name), name);
}

function mount(document: Document, skin: Skin, name: string, faces: readonly WornFace[], parts: readonly Ornament[], materials: ReadonlyMap<string, Material>): void {
  if (parts.length === 0 || document.getRoot().listNodes().some((node: Node): boolean => node.getName() === name)) throw new Error(`Invalid layer ${name}`);
  const node = document.createNode(name).setSkin(skin).setMesh(document.createMesh(name));
  required(document.getRoot().listScenes()[0], 'scene').addChild(node);
  mountOrnaments(document, node, faces, parts, materials);
}

function undercoat(document: Document, piece: string): readonly WornFace[] {
  return facesOf(garments(document, [piece], piece.startsWith('Peasant_') ? 'MI_Peasant' : 'MI_Ranger'));
}

function everyday(document: Document, piece: string, name: string): void {
  const faces = undercoat(document, piece);
  const parts = legCraft(piece, soupOf(faces), 'cloth');
  const materials = new Map(document.getRoot().listMaterials().map((mat: Material): [string, Material] => [mat.getName(), mat]));
  mount(document, required(base(document, piece).getSkin(), piece), name, faces, parts, materials);
}

function tailor(document: Document, names: readonly string[]): void {
  for (const name of names) {
    const part = required(base(document, name).getMesh(), name);
    for (const source of part.listPrimitives()) shape(source, (point: Vector3): Vector3 => fitLeg(name, point));
  }
}

const UNDERLAY = { start: 1.31, end: 1.37, face: 0.102, ratio: 0.18 } as const;

function pressBuckle(point: Vector3): Vector3 {
  if (point.y > UNDERLAY.start && point.y < UNDERLAY.end && point.z > UNDERLAY.face) {
    point.z = UNDERLAY.face + (point.z - UNDERLAY.face) * UNDERLAY.ratio;
  }
  return settle(point);
}

async function main(): Promise<void> {
  const input: string = required(process.argv[2], 'directory of original tailored ranger.glb and peasant.glb');
  const io = await modelFiles();
  const [ranger, peasant, armour] = await Promise.all([io.read(join(input, 'ranger.glb')), io.read(join(input, 'peasant.glb')), io.read(join(input, 'ranger.glb'))]);
  const rig: Skin = bareSkeleton(armour);
  const materials: Map<string, Material> = new Map();
  for (const key of Object.keys(LAYERS)) {
    const material = armour.createMaterial('forge_' + key).setDoubleSided(true).setMetallicFactor(METAL[key] ?? 0).setExtras({ fixedTrim: true });
    if (key === 'jewel') material.setBaseColorFactor([0.07, 0.83, 0.89, 1]).setEmissiveFactor([0.01, 0.13, 0.14]);
    materials.set(key, material);
  }
  for (const part of required(base(peasant, 'Peasant_Arms').getMesh(), 'shirt sleeves').listPrimitives()) shape(part, fitShortSleeve);
  tailor(peasant, ['Peasant_Legs']);
  fitBelts(ranger);
  tailor(ranger, ['Ranger_Legs', 'Warden_Legs', 'Ranger_Feet', 'Warden_Feet']);
  for (const part of required(base(ranger, 'Ranger_Bracers').getMesh(), 'bracers').listPrimitives()) shape(part, fitBracer);
  base(ranger, 'Warden_Bracers').setMesh(required(base(ranger, 'Ranger_Bracers').getMesh(), 'bracers'));
  everyday(ranger, 'Ranger_Feet', 'Road_Boots');
  everyday(peasant, 'Peasant_Feet', 'Cloth_Boots');
  everyday(peasant, 'Peasant_Legs', 'Cloth_Knees');
  const travel = undercoat(ranger, 'Traveller_Arms');
  const leather: Ornament[] = armCraft('Ranger_Arms', soupOf(travel), 'leather');
  const road = undercoat(ranger, 'Traveller_Body');
  const trim = new Map(ranger.getRoot().listMaterials().map((mat: Material): [string, Material] => [mat.getName(), mat]));
  const skin = required(base(ranger, 'Traveller_Body').getSkin(), 'traveller');
  mount(ranger, skin, 'Road_Kit', road, beltKit(soupOf(road)), trim);
  mount(ranger, skin, 'Road_Cap', travel, leather.slice(leather.length / 2), trim);
  const attach = (piece: string, name: string, kind: Exclude<ArmourMaterial, 'cloth'>): void => {
    const faces = undercoat(piece.startsWith('Peasant_') ? peasant : ranger, piece);
    const soup = soupOf(faces);
    const parts = piece.endsWith('_Arms') || piece.endsWith('_Bracers') ? armCraft(piece, soup, kind) : legCraft(piece, soup, kind);
    mount(armour, rig, name, faces, parts, materials);
  };
  for (const [piece, name] of FRAME_PARTS) attach(piece, name, 'leather');
  for (const part of required(base(ranger, 'Ranger_Body').getMesh(), 'closed coat').listPrimitives()) shape(part, pressBuckle);
  const coat = undercoat(ranger, 'Ranger_Body');
  mount(armour, rig, 'Field_Kit', coat, beltKit(soupOf(coat)), materials);
  mount(armour, rig, 'Gate_Body', coat, cuirassOf(soupOf(coat), 'plate', true), materials);
  mount(armour, rig, 'Tassets', coat, tassets(soupOf(coat)), materials);
  const hood = undercoat(ranger, 'Ranger_Hood');
  mount(armour, rig, 'Great_Brow', hood, helmCrest(false), materials);
  mount(armour, rig, 'Storm_Crest', hood, helmCrest(true), materials);
  const guard = armour.createNode('Gorget').setSkin(rig).setMesh(armour.createMesh('Gorget'));
  required(armour.getRoot().listScenes()[0], 'scene').addChild(guard);
  const head = await io.read('public/models/characters/man.glb');
  mountOrnaments(armour, guard, coat, neckGuard(true), materials, prepareBody(bodySurface(head, 'skin', 'male collar')));
  for (const kind of ['leather', 'mail', 'plate'] as const) {
    const prefix: string = kind === 'plate' ? 'Plate' : kind === 'mail' ? 'Mail' : 'Hide';
    mount(armour, rig, prefix + '_Body', coat, cuirassOf(soupOf(coat), kind), materials);
    for (const [piece, name] of OUTFIT_PARTS) attach(piece, prefix + '_' + name, kind);
  }
  await dressMaterials(armour, materials, LAYERS);
  await Promise.all(Object.entries({ armour, ranger, peasant }).map(async ([name, document]: [string, Document]): Promise<void> => {
    await document.transform(prune({ keepLeaves: true }));
    compress(document);
    await io.write(join(OUTFITS, name + '.glb'), document);
  }));
}

if (import.meta.main) await main();
