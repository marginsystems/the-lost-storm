import type { Buffer as GltfBuffer, Document, Material, Node, Skin } from '@gltf-transform/core';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { statSync } from 'node:fs';
import { ironshodBoots, travellerBoots } from './mage-ankle-boots.ts';
import { bareFoot, paintedNails } from './mage-bare-foot.ts';
import type { ClothPart } from './mage-cloth-shape.ts';
import { fabricsOf, skinOf, type Fabric } from './mage-fabrics.ts';
import { ankleBand, footless, greaveHose } from './mage-footless.ts';
import { footInHeels, insideHeels } from './mage-heel-styles.ts';
import { onFoot, UNDER_SHOE, type Fitted, type Pair } from './mage-heels.ts';
import { bareLeg, legOn, legRun, type BareLeg, type RunPlan } from './mage-leg-run.ts';
import type { LegSide } from './mage-net-shape.ts';
import { bastionBoots, ironHeels } from './mage-plate-heels.ts';
import { hushfootHeels } from './mage-ribbon-heels.ts';
import { forkstepSandals, mistSandals, striderSandals } from './mage-sandals.ts';
import { millrunBoots, mudcakedBoots, stormrunnerBoots, wardenBoots } from './mage-tall-boots.ts';
import { thinned } from './mage-thinned.ts';
import { fittedOn, wornLegs, type WornLegs } from './mage-worn-legs.ts';
import { bareSkeleton, compress, joined, primitiveOf, required, type Skinned } from './mage-worn-parts.ts';

const CONFIG = {
  body: 'public/models/characters/dawn-mage.glb',
  wardrobe: 'public/models/wear/mage/wardrobe.glb',
  first: 'public/models/wear/mage/default.glb',
  out: 'public/models/wear/mage/shoes.glb',
  skin: 'skin',
  gold: 'storm_filigree',
  replaced: 'Mage_Boots',
  family: 'Mage_Shoe_',
} as const;

const LEATHER: Fabric = { roughness: 0.46, metallic: 0, woven: 0.12, weave: 'leather' };

const FABRICS: Readonly<Record<string, Fabric>> = {
  leather: LEATHER,
  suede: { roughness: 0.92, metallic: 0, woven: 0.9, weave: 'leather' },
  patent: { roughness: 0.2, metallic: 0.05, woven: 0 },
  satin: { roughness: 0.4, metallic: 0, woven: 0.15 },
  cloth: { roughness: 0.84, metallic: 0, woven: 0.5 },
  rubber: { roughness: 0.8, metallic: 0, woven: 0 },
  steel: { roughness: 0.52, metallic: 0.62, woven: 0 },
  brass: { roughness: 0.42, metallic: 0.62, woven: 0 },
  feather: { roughness: 0.62, metallic: 0.12, woven: 0 },
  gem: { roughness: 0.24, metallic: 0, woven: 0 },
  nail: { roughness: 0.2, metallic: 0, woven: 0 },
  hose: { roughness: 0.58, metallic: 0, woven: 0 },
};

type Cut = (leg: BareLeg) => Pair;

const FIRST_PAIR: Cut = travellerBoots;

const PAIRS: readonly Cut[] = [
  mudcakedBoots, striderSandals, wardenBoots, ironshodBoots, ironHeels, stormrunnerBoots, bastionBoots,
  forkstepSandals, hushfootHeels, mistSandals, millrunBoots,
];

type Fit = (fitted: Fitted) => readonly Skinned[];

interface Shelf {
  readonly document: Document;
  readonly skin: Skin;
  readonly looks: ReadonlyMap<string, Material>;
}

function jointsOf(skin: Skin): (name: string) => number {
  const names: readonly string[] = skin.listJoints().map((joint: Node): string => joint.getName());
  return (name: string): number => {
    const index: number = names.indexOf(name);
    if (index < 0) throw new Error(`No joint ${name}`);
    return index;
  };
}

function stock({ document, skin, looks }: Shelf, piece: string, parts: readonly Skinned[]): string {
  const root = document.getRoot();
  const buffer: GltfBuffer = required(root.listBuffers()[0], 'buffer');
  const scene = required(root.listScenes()[0], 'scene');
  const material: string = required(parts[0], piece).material;
  if (parts.some((part: Skinned): boolean => part.material !== material)) throw new Error(`${piece} mixes materials`);
  const made: Skinned = joined(material, parts.map((part: Skinned): Skinned => thinned(part)));
  scene.addChild(document.createNode(piece).setMesh(document.createMesh(piece).addPrimitive(primitiveOf(document, buffer, made, required(looks.get(material), material)))).setSkin(skin));
  return `${piece}: ${made.indices.length / 3} triangles`;
}

function stockPair(shelf: Shelf, pair: Pair, fit: Fit): readonly string[] {
  return Object.entries(pair).map(([piece, parts]: [string, readonly Fitted[]]): string => stock(shelf, piece, parts.flatMap(fit)));
}

function bothLegs(shelf: Shelf, piece: string, fit: Fit, made: (side: LegSide) => ClothPart): string {
  return stock(shelf, piece, fit(onFoot(made('left'))));
}

function legsOf(shelf: Shelf, { leg, normalAt }: WornLegs, fit: Fit): string {
  return bothLegs(shelf, `${CONFIG.family}Bare_Legs`, fit, (side: LegSide): ClothPart => bareLeg(leg, side, { last: footInHeels(0), end: insideHeels }, CONFIG.skin, normalAt));
}

async function main(): Promise<void> {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  const io: NodeIO = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const [body, wardrobe, first] = await Promise.all([io.read(CONFIG.body), io.read(CONFIG.wardrobe), io.read(CONFIG.first)]);
  const worn: WornLegs = wornLegs(wardrobe);
  const left: BareLeg = legOn(worn.leg, 'left');
  const skin: Skin = bareSkeleton(body);
  const looks: Map<string, Material> = fabricsOf(body, wardrobe, FABRICS);
  looks.set(CONFIG.skin, skinOf(body, wardrobe, CONFIG.skin));
  const shelf: Shelf = { document: body, skin, looks };
  const fit: Fit = fittedOn(worn, jointsOf(skin));
  const hose: RunPlan = greaveHose({ last: footInHeels(UNDER_SHOE), end: insideHeels }, 'hose');
  const report: readonly string[] = [
    legsOf(shelf, worn, fit),
    bothLegs(shelf, `${CONFIG.family}Bare_Feet`, fit, (side: LegSide): ClothPart => bareFoot(worn.leg, side, CONFIG.skin, worn.normalAt)),
    stock(shelf, `${CONFIG.family}Nails`, fit(onFoot(paintedNails('nail')))),
    bothLegs(shelf, `${CONFIG.family}Hose`, fit, (side: LegSide): ClothPart => legRun(worn.leg, side, hose)),
    stock(shelf, `${CONFIG.family}Leggings`, [onFoot(legRun(worn.leg, 'left', footless(hose))), onFoot(ankleBand(worn.leg, 'left', hose, 'hose'))].flatMap(fit)),
    ...PAIRS.flatMap((cut: Cut): readonly string[] => stockPair(shelf, cut(left), fit)),
  ];
  await body.transform(prune(), reorder({ encoder: MeshoptEncoder, target: 'size' }));
  compress(body);
  await io.write(CONFIG.out, body);

  const outfit = first.getRoot();
  for (const node of outfit.listNodes().filter((candidate: Node): boolean => candidate.getName() === CONFIG.replaced || candidate.getName().startsWith(CONFIG.family))) {
    node.getMesh()?.dispose();
    node.dispose();
  }
  for (const material of outfit.listMaterials().filter((candidate: Material): boolean => candidate.getName() === 'leather')) material.dispose();
  const firstLooks: Map<string, Material> = fabricsOf(first, wardrobe, { leather: LEATHER });
  for (const name of [CONFIG.skin, CONFIG.gold]) firstLooks.set(name, required(outfit.listMaterials().find((candidate: Material): boolean => candidate.getName() === name), name));
  const firstSkin: Skin = required(outfit.listSkins()[0], 'skin');
  const firstShelf: Shelf = { document: first, skin: firstSkin, looks: firstLooks };
  const firstFit: Fit = fittedOn(worn, jointsOf(firstSkin));
  const swapped: readonly string[] = [legsOf(firstShelf, worn, firstFit), ...stockPair(firstShelf, FIRST_PAIR(left), firstFit)];
  await first.transform(prune({ keepLeaves: true }));
  compress(first);
  await io.write(CONFIG.first, first);
  process.stdout.write(`${report.join('\n')}\nWrote ${CONFIG.out}: ${Math.round(statSync(CONFIG.out).size / 1024)} KB\n${swapped.join('\n')}\nWrote ${CONFIG.first}: ${Math.round(statSync(CONFIG.first).size / 1024)} KB\n`);
}

if (import.meta.main) await main();
