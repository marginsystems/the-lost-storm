import type { Buffer as GltfBuffer, Document, Material, Node } from '@gltf-transform/core';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { statSync } from 'node:fs';
import { Vector3 } from 'three';
import type { Soup } from './mage-cloth-shape.ts';
import { smooth, within } from './mage-cloth-shape.ts';
import { fabricsOf, skinOf, type Fabric } from './mage-fabrics.ts';
import { footInHeels, insideHeels, PAIRS } from './mage-heel-styles.ts';
import { UNDER_SHOE, type Fitted, type Pair } from './mage-heels.ts';
import { hoseLeg } from './mage-hose.ts';
import { lapOver, type Lap } from './mage-lap.ts';
import { bareLeg } from './mage-leg-run.ts';
import { maid } from './mage-maid.ts';
import type { LegSide } from './mage-net-shape.ts';
import { nurse } from './mage-nurse.ts';
import { officer } from './mage-officer.ts';
import { steward } from './mage-steward.ts';
import { girthOf } from './mage-tailor.ts';
import { thinned } from './mage-thinned.ts';
import type { Figure, Hold, Stitched, Uniform } from './mage-uniforms.ts';
import { fittedOn, SIDES, wornLegs, type WornLegs } from './mage-worn-legs.ts';
import { bareSkeleton, blended, compress, draped, evened, facesOf, garments, held, joined, primitiveOf, required, soupOf, wornNear, wornShares, type Shares, type Skinned, type WornFace, type WornSpot } from './mage-worn-parts.ts';

const CONFIG = {
  body: 'public/models/characters/dawn-mage.glb',
  wardrobe: 'public/models/wear/mage/wardrobe.glb',
  first: 'public/models/wear/mage/default.glb',
  out: 'public/models/wear/mage/uniforms.glb',
  head: 'DEF-spine.006',
  skin: 'skin',
  legs: 'Mage_Uniform_Bare_Legs',
  stockings: 'Mage_Uniform_Stockings',
  torso: { low: 0.76, high: 1.17, step: 0.005, angles: 72, middle: 0.005, reach: 0.4, passes: 14 },
  neck: { low: 1.262, high: 1.294, step: 0.002, angles: 36, middle: -0.026, reach: 0.07, passes: 0 },
  shoulders: { low: new Vector3(-0.006, 1.08, -0.2), high: new Vector3(0.114, 1.279, 0.2) },
  throat: { low: new Vector3(-0.05, 1.25, -0.075), high: new Vector3(0.05, 1.3, 0.02) },
  arm: { low: new Vector3(0.06, 1.05, -0.12), high: new Vector3(0.3, 1.3, 0.06) },
  yoke: { low: 0.9, high: 0.99 },
  middle: 0.03,
  drape: { half: 0.03, low: 1.052, high: 1.115, top: [1.185, 1.21], front: [0.03, 0.06], free: [0.007, 0.018] },
} as const;

const UNIFORMS: Readonly<Record<string, (figure: Figure) => Uniform>> = { maid, nurse, steward, officer };

const FABRICS: Readonly<Record<string, Fabric>> = {
  cloth: { roughness: 0.84, metallic: 0, woven: 0.6 },
  satin: { roughness: 0.42, metallic: 0, woven: 0.15 },
  patent: { roughness: 0.2, metallic: 0.05, woven: 0 },
  brass: { roughness: 0.46, metallic: 0.62, woven: 0 },
  braid: { roughness: 0.74, metallic: 0.12, woven: 0.5 },
  hose: { roughness: 0.58, metallic: 0, woven: 0 },
};

function facesIn(document: Document, names: readonly string[], material: string): readonly WornFace[] {
  return facesOf(garments(document, names, material));
}

async function main(): Promise<void> {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  const io: NodeIO = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const [body, wardrobe, first] = await Promise.all([io.read(CONFIG.body), io.read(CONFIG.wardrobe), io.read(CONFIG.first)]);
  const skinFaces: readonly WornFace[] = facesIn(body, ['body'], 'skin');
  const armFaces: readonly WornFace[] = facesIn(wardrobe, ['Mage_Woven_Hands'], 'skin');
  const torsoFaces: readonly WornFace[] = [...skinFaces, ...facesIn(first, ['Mage_Top'], 'outfit'), ...facesIn(wardrobe, ['Mage_Woven_Legs'], 'cloth'), ...facesIn(wardrobe, ['Mage_Leather_Legs'], 'skin')];
  const whole: Soup = soupOf(skinFaces);
  const figure: Figure = {
    torso: girthOf(soupOf(torsoFaces), CONFIG.torso),
    neck: girthOf(within(whole, CONFIG.throat.low, CONFIG.throat.high), CONFIG.neck),
    shoulders: within(whole, CONFIG.shoulders.low, CONFIG.shoulders.high),
    arms: within(soupOf([...skinFaces, ...armFaces]), CONFIG.arm.low, CONFIG.arm.high),
    hair: soupOf([...facesIn(body, ['hair'], 'hair'), ...facesIn(body, ['hair_crown'], 'hair')]),
  };
  const legFaces: readonly WornFace[] = facesIn(wardrobe, ['Mage_Leather_Legs', 'Mage_Woven_Boots'], 'skin');
  const bare: (at: Vector3) => WornSpot = wornNear(skinFaces);
  const onBody: (at: Vector3) => Shares = draped(evened(wornShares([...torsoFaces, ...armFaces]), CONFIG.middle), (at: Vector3): number => bare(at).far, CONFIG.drape);
  const onMini: (at: Vector3) => Shares = wornShares(facesIn(wardrobe, ['Mage_Plate_Royal_Skirt'], 'cloth'));
  const lap: Lap = lapOver(legFaces);
  const onSkirt = (at: Vector3): Shares => blended(lap(onMini(at), at), onBody(at), smooth(CONFIG.yoke.low, CONFIG.yoke.high, at.y));
  const skin = bareSkeleton(body);
  const names: readonly string[] = skin.listJoints().map((joint: Node): string => joint.getName());
  const jointOf = (name: string): number => {
    const index: number = names.indexOf(name);
    if (index < 0) throw new Error(`No joint ${name}`);
    return index;
  };
  const heldBy = (hold: Hold): ((at: Vector3) => Shares) => {
    if (hold instanceof Vector3) {
      const shares: Shares = onBody(hold);
      return (): Shares => shares;
    }
    switch (hold) {
      case 'body':
        return onBody;
      case 'skirt':
        return onSkirt;
      case 'head':
        return (): Shares => new Map<string, number>([[CONFIG.head, 1]]);
    }
    return onBody;
  };
  const root = body.getRoot();
  const buffer: GltfBuffer = required(root.listBuffers()[0], 'buffer');
  const scene = required(root.listScenes()[0], 'scene');
  const looks: Map<string, Material> = fabricsOf(body, wardrobe, FABRICS);
  looks.set(CONFIG.skin, skinOf(body, wardrobe, CONFIG.skin));
  const add = (piece: string, made: Skinned): string => {
    scene.addChild(body.createNode(piece).setMesh(body.createMesh(piece).addPrimitive(primitiveOf(body, buffer, made, required(looks.get(made.material), made.material)))).setSkin(skin));
    return `${piece}: ${made.indices.length / 3} triangles`;
  };
  const dresses: readonly string[] = Object.values(UNIFORMS).flatMap((cut: (from: Figure) => Uniform): readonly string[] => Object.entries(cut(figure)).map(([piece, parts]: [string, readonly Stitched[]]): string => add(piece, joined(required(parts[0], piece).part.material, parts.map(({ part, hold }: Stitched): Skinned => held(part, heldBy(hold), jointOf))))));
  const worn: WornLegs = wornLegs(wardrobe);
  const { leg, on: onFeet, normalAt } = worn;
  const fitted: (fitted: Fitted) => readonly Skinned[] = fittedOn(worn, jointOf);
  const heels: readonly string[] = PAIRS.flatMap((pair: () => Pair): readonly string[] => Object.entries(pair()).map(([piece, parts]: [string, readonly Fitted[]]): string => add(piece, joined(required(parts[0], piece).part.material, parts.flatMap(fitted)))));
  const legs: readonly string[] = [
    add(CONFIG.legs, joined(CONFIG.skin, SIDES.map((side: LegSide): Skinned => thinned(held(bareLeg(leg, side, { last: footInHeels(0), end: insideHeels }, CONFIG.skin, normalAt), onFeet, jointOf))))),
    add(CONFIG.stockings, joined('hose', SIDES.map((side: LegSide): Skinned => thinned(held(hoseLeg(leg, side, { last: footInHeels(UNDER_SHOE), end: insideHeels }, 'hose'), onFeet, jointOf))))),
  ];
  await body.transform(prune(), reorder({ encoder: MeshoptEncoder, target: 'size' }));
  compress(body);
  await io.write(CONFIG.out, body);
  process.stdout.write(`${[...dresses, ...heels, ...legs].join('\n')}\nWrote ${CONFIG.out}: ${Math.round(statSync(CONFIG.out).size / 1024)} KB\n`);
}

if (import.meta.main) await main();
