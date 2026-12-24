import type { Buffer as GltfBuffer, Node } from '@gltf-transform/core';
import { Material, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { copyToDocument, prune, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { statSync } from 'node:fs';
import sharp from 'sharp';
import { Vector3 } from 'three';
import { tuckedIn, type ClothPart } from './mage-cloth-shape.ts';
import { fabricsOf } from './mage-fabrics.ts';
import { ankleBand, footless, HELD_EDGE } from './mage-footless.ts';
import { footInHeels, insideHeels } from './mage-heel-styles.ts';
import { UNDER_SHOE } from './mage-heels.ts';
import { legRun, type RunPlan } from './mage-leg-run.ts';
import { NET, netPixels, type LegSide } from './mage-net-shape.ts';
import { HEM_OVER_NET, shortsLeg } from './mage-shorts-shape.ts';
import { mended } from './mage-seal-shape.ts';
import { thinned, type Stretch } from './mage-thinned.ts';
import { SIDES, wornLegs } from './mage-worn-legs.ts';
import { bareSkeleton, compress, facesOf, garments, held, joined, primitiveOf, required, soupOf, wornShares, type Garment, type Shares, type Skinned, type WornFace, type WornPoint } from './mage-worn-parts.ts';

const CONFIG = {
  body: 'public/models/characters/dawn-mage.glb',
  wardrobe: 'public/models/wear/mage/wardrobe.glb',
  out: 'public/models/wear/mage/fishnets.glb',
  skin: 'skin',
  material: 'netted_skin',
  legs: ['Mage_Leather_Legs', 'Mage_Woven_Boots'],
  net: 'Mage_Fishnets',
  footless: { piece: 'Mage_Fishnets_Footless', band: 'Mage_Fishnets_Footless_Band', material: 'hose' },
  seat: { piece: 'Mage_Woven_Legs', material: 'cloth' },
  pixels: 128,
} as const;

const UNDER_LEGS = { shown: 0.815, hidden: 0.806, in: 0.0025 } as const;

interface ShortsCut {
  readonly piece: string;
  readonly fabric: string;
}

const SHORTS_CUTS: readonly ShortsCut[] = [
  { piece: 'Mage_Net_Shorts_Satin', fabric: 'onyx_satin' },
  { piece: 'Mage_Net_Shorts_Cloth', fabric: 'cloth' },
  { piece: 'Mage_Net_Shorts_Mail', fabric: 'under' },
];

function sewn(garment: Garment): Garment {
  const part: ClothPart = mended(garment.part);
  return { ...garment, part, points: garment.points.map((point: WornPoint, corner: number): WornPoint => ({ ...point, at: new Vector3().fromArray(part.positions, corner * 3) })) };
}

function underLegs({ part }: Garment): ClothPart {
  const whole: ClothPart = mended(part);
  return { ...whole, positions: tuckedIn(whole, UNDER_LEGS) };
}

async function main(): Promise<void> {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  const io: NodeIO = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const [body, wardrobe] = await Promise.all([io.read(CONFIG.body), io.read(CONFIG.wardrobe)]);
  const legs: readonly Garment[] = garments(wardrobe, CONFIG.legs, CONFIG.skin).map(sewn);
  const seat: readonly Garment[] = garments(wardrobe, [CONFIG.seat.piece], CONFIG.seat.material);
  const hipsUnder: readonly ClothPart[] = seat.map(underLegs);
  const hips: readonly WornFace[] = [...facesOf(seat), ...facesOf(legs)];
  const onHips: (at: Vector3) => Shares = wornShares(hips);
  const skin = bareSkeleton(body);
  const names: readonly string[] = skin.listJoints().map((joint: Node): string => joint.getName());
  const jointOf = (name: string): number => {
    const index: number = names.indexOf(name);
    if (index < 0) throw new Error(`No joint ${name}`);
    return index;
  };
  const picture: Buffer = await sharp(netPixels(CONFIG.pixels), { raw: { width: CONFIG.pixels, height: CONFIG.pixels, channels: 3 } }).png({ compressionLevel: 9 }).toBuffer();
  const texture = body.createTexture('fishnet').setImage(new Uint8Array(picture)).setMimeType('image/png');
  const bareSkin: Material = required(legs[0], 'bare skin').material;
  const material: Material = body.createMaterial(CONFIG.material).setBaseColorFactor(bareSkin.getBaseColorFactor()).setRoughnessFactor(bareSkin.getRoughnessFactor()).setMetallicFactor(0).setBaseColorTexture(texture);
  const root = body.getRoot();
  const buffer: GltfBuffer = required(root.listBuffers()[0], 'buffer');
  const scene = required(root.listScenes()[0], 'scene');
  const add = (piece: string, made: Skinned, look: Material): string => {
    scene.addChild(body.createNode(piece).setMesh(body.createMesh(piece).addPrimitive(primitiveOf(body, buffer, made, look))).setSkin(skin));
    return `${piece}: ${made.indices.length / 3} triangles`;
  };
  const { leg, on: onFeet } = wornLegs(wardrobe);
  const { net, footless: open } = CONFIG;
  const plan: RunPlan = { top: NET.top, last: footInHeels(UNDER_SHOE), lift: NET.lift, end: insideHeels, around: NET.meshesAround, along: 1 / NET.meshHeight, material: CONFIG.material };
  const onBoth = (kind: string, made: (side: LegSide) => ClothPart, keeps: readonly Stretch[] = []): Skinned => joined(kind, SIDES.map((side: LegSide): Skinned => thinned(held(made(side), onFeet, jointOf), { printed: true, keeps })));
  const band: Material = required(fabricsOf(body, wardrobe, { [open.material]: { roughness: 0.58, metallic: 0, woven: 0 } }).get(open.material), open.material);
  const nets: readonly string[] = [
    add(net, onBoth(CONFIG.material, (side: LegSide): ClothPart => legRun(leg, side, plan), [HEM_OVER_NET]), material),
    add(open.piece, onBoth(CONFIG.material, (side: LegSide): ClothPart => legRun(leg, side, footless(plan)), [HELD_EDGE, HEM_OVER_NET]), material),
    add(open.band, onBoth(open.material, (side: LegSide): ClothPart => ankleBand(leg, side, plan, open.material), [HELD_EDGE]), band),
  ];
  const fabrics: readonly Material[] = SHORTS_CUTS.map(({ fabric }: ShortsCut): Material => required(wardrobe.getRoot().listMaterials().find((candidate: Material): boolean => candidate.getName() === fabric), fabric));
  const copies = copyToDocument(body, wardrobe, [...fabrics]);
  const shorts: readonly string[] = SHORTS_CUTS.map(({ piece, fabric }: ShortsCut, index: number): string => {
    const look = copies.get(required(fabrics[index], fabric));
    if (!(look instanceof Material)) throw new Error(`Missing ${fabric}`);
    const legsOf: readonly ClothPart[] = SIDES.map((side: LegSide): ClothPart => shortsLeg(soupOf(hips), { side, material: fabric }));
    return add(piece, joined(fabric, [...hipsUnder, ...legsOf].map((part: ClothPart): Skinned => held(part, onHips, jointOf))), look);
  });
  await body.transform(prune(), reorder({ encoder: MeshoptEncoder, target: 'size' }));
  compress(body);
  await io.write(CONFIG.out, body);
  process.stdout.write(`${[...nets, ...shorts].join('\n')}\nWrote ${CONFIG.out}: ${Math.round(statSync(CONFIG.out).size / 1024)} KB\n`);
}

if (import.meta.main) await main();
