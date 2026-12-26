import type { Document, Mesh, Material, Node, Primitive } from '@gltf-transform/core';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { join } from 'node:path';
import { compress, facesOf, garments, held, joined, jointIn, primitiveOf, required, soupOf, wornShares, type Skinned, type WornFace } from './mage-worn-parts.ts';
import { dressMaterials, type Textile } from './mage-textiles.ts';
import { travellerAtlas } from './traveller-atlas.ts';
import { bodySurface, prepareBody, type PreparedBody } from './fit-over.ts';
import { fitCollar, tailorFit } from './traveller-fit.ts';
import { regalia, type Ornament } from './traveller-regalia.ts';

const OUTFITS = [
  { file: 'ranger.glb', material: 'MI_Ranger', parts: ['Traveller_Body', 'Traveller_Arm_Skin', 'Ranger_Belt_1', 'Ranger_Belt_2', 'Ranger_Feet'] },
  { file: 'peasant.glb', material: 'MI_Peasant', parts: ['Peasant_Body'] },
] as const;

const HARDWARE: Readonly<Record<string, Textile>> = { trim: 'brass', lining: 'twill', strap: 'leather', oath_Peasant_Arms: 'brass' };

function mount(document: Document, name: string, fabric: string, materials: ReadonlyMap<string, Material>, neck: PreparedBody): void {
  const root = document.getRoot();
  const node: Node = required(root.listNodes().find((item: Node): boolean => item.getName() === name), name);
  const faces = facesOf(garments(document, [name], name === 'Traveller_Arm_Skin' ? 'skin' : fabric));
  const parts: Ornament[] = regalia(name, soupOf(faces));
  mountOrnaments(document, node, faces, parts, materials, neck);
}

export function mountOrnaments(document: Document, node: Node, faces: readonly WornFace[], parts: readonly Ornament[], materials: ReadonlyMap<string, Material>, neck?: PreparedBody): void {
  const name: string = node.getName();
  const buffer = required(document.getRoot().listBuffers()[0], 'buffer');
  const mesh: Mesh = required(node.getMesh(), name);
  const joints: string[] = required(node.getSkin(), 'skin').listJoints().map((joint: Node): string => joint.getName());
  const follow = wornShares(faces);
  for (const key of new Set(parts.map(({ cut }: Ornament): string => cut.material))) {
    const pieces: Ornament[] = parts.filter(({ cut }: Ornament): boolean => cut.material === key);
    const fitted: Skinned[] = pieces.map(({ cut, pin, collar }: Ornament): Skinned => {
      if (collar === true) return fitCollar(cut, required(neck, 'neck'), follow, joints);
      const anchor = pin === undefined ? null : follow(pin);
      return held(cut, anchor === null ? follow : () => anchor, (bone: string): number => jointIn(joints, bone));
    });
    const body: Skinned = joined(key, fitted);
    const colors: number[] = [];
    for (const { cut, color, wear } of pieces) {
      for (let i: number = 0; i < cut.positions.length; i += 3) {
        const level: number = wear?.[i / 3] ?? 1;
        if (key === 'jewel') colors.push(level, level, level);
        else colors.push(color.r * level, color.g * level, color.b * level);
      }
    }
    if (body.positions.length > 3 * 65535) throw new Error(`Too many vertices for ${name} ${key}`);
    const part: Primitive = primitiveOf(document, buffer, body, required(materials.get(key), key));
    part.setAttribute('COLOR_0', document.createAccessor().setArray(new Float32Array(colors)).setType('VEC3').setBuffer(buffer));
    mesh.addPrimitive(part);
  }
}

async function ornaments(document: Document, garment: string, pieces: readonly string[], neck: PreparedBody): Promise<void> {
  const root = document.getRoot();
  const mats: Map<string, Material> = new Map(root.listMaterials().map((mat: Material): [string, Material] => [mat.getName(), mat]));
  for (const key of ['trim', 'lining', 'strap']) {
    if (mats.has(key)) throw new Error('Use unadorned input GLBs');
    const material: Material = document.createMaterial(key).setMetallicFactor(key === 'trim' ? 0.58 : 0).setDoubleSided(true).setExtras({ fixedTrim: true });
    mats.set(key, material);
  }
  for (const piece of pieces) mount(document, piece, garment, mats, neck);
  const finishes: Record<string, Textile> = {};
  for (const [name, textile] of Object.entries(HARDWARE)) {
    if (mats.has(name)) finishes[name] = textile;
  }
  await dressMaterials(document, mats, finishes);
}

async function main(): Promise<void> {
  const [source, originals] = process.argv.slice(2);
  if (source === undefined || originals === undefined) throw new Error('usage: node tools/build-traveller.ts <Quaternius outfit textures> <original man.glb, ranger.glb and peasant.glb directory>');
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const body: Document = await io.read(join(originals, 'man.glb'));
  const neck: PreparedBody = prepareBody(bodySurface(body, 'skin', 'male collar'));
  await Promise.all(OUTFITS.map(async ({ file, material, parts }: typeof OUTFITS[number]): Promise<void> => {
    const document = await io.read(join(originals, file));
    tailorFit(document);
    await travellerAtlas(document, source);
    await ornaments(document, material, parts, neck);
    await document.transform(prune({ keepLeaves: true }));
    compress(document);
    await io.write(join('public/models/wear/man', file), document);
  }));
}

if (import.meta.main) await main();
