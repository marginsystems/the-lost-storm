import type { Accessor, Buffer as GltfBuffer, Document, Material, Node } from '@gltf-transform/core';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { statSync } from 'node:fs';
import sharp from 'sharp';
import { Matrix4, Vector3 } from 'three';
import type { ClothPart, Soup } from './mage-cloth-shape.ts';
import { netLeg, netPixels, type LegSide } from './mage-net-shape.ts';
import { bareSkeleton, compress, primitiveOf, strongest, wornShares, type Shares, type Skinned, type WornPoint } from './mage-worn-parts.ts';

const CONFIG = {
  body: 'public/models/characters/dawn-mage.glb',
  wardrobe: 'public/models/wear/mage/wardrobe.glb',
  first: 'public/models/wear/mage/default.glb',
  out: 'public/models/wear/mage/fishnets.glb',
  skin: 'skin',
  material: 'netted_skin',
  legs: ['Mage_Leather_Legs', 'Mage_Woven_Boots'],
  top: 0.772,
  floor: 0.195,
  pixels: 128,
  influences: 4,
} as const;

interface NetCut {
  readonly piece: string;
  readonly boots: readonly string[];
}

const CUTS: readonly NetCut[] = [
  { piece: 'Mage_Fishnets_Ankle', boots: ['Mage_Woven_Boots', 'Mage_Woven_Boots_Trim'] },
  { piece: 'Mage_Fishnets_Calf', boots: ['Mage_Leather_Boots', 'Mage_Leather_Boots_Trim'] },
  { piece: 'Mage_Fishnets_Knee', boots: ['Mage_Boots'] },
  { piece: 'Mage_Fishnets_Armoured', boots: ['Mage_Mail_Boots', 'Mage_Mail_Boots_Armor', 'Mage_Plate_Boots', 'Mage_Plate_Boots_Armor', 'Mage_Plate_Boots_Trim'] },
];

interface BareLegs {
  readonly soup: Soup;
  readonly points: readonly WornPoint[];
  readonly colour: readonly [number, number, number, number];
  readonly roughness: number;
}

function required<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new Error(`Missing ${what}`);
  return value;
}

function cornersOf(documents: readonly Document[], names: readonly string[], wanted: (material: string) => boolean): Soup {
  const corners: number[] = [];
  for (const node of documents.flatMap((document: Document): readonly Node[] => document.getRoot().listNodes())) {
    if (!names.includes(node.getName())) continue;
    const world: Matrix4 = new Matrix4().fromArray(node.getWorldMatrix());
    for (const part of required(node.getMesh(), `${node.getName()} mesh`).listPrimitives()) {
      if (!wanted(part.getMaterial()?.getName() ?? '')) continue;
      const position: Accessor = required(part.getAttribute('POSITION'), 'positions');
      const order: Accessor = required(part.getIndices(), 'indices');
      for (let index: number = 0; index < order.getCount(); index += 1) corners.push(...new Vector3().fromArray(position.getElement(order.getScalar(index), [])).applyMatrix4(world).toArray());
    }
  }
  if (corners.length === 0) throw new Error(`Nothing drawn in ${names.join(', ')}`);
  return { corners: Float64Array.from(corners) };
}

function bareLegs(document: Document): BareLegs {
  const joints: readonly string[] = required(document.getRoot().listSkins()[0], 'skin').listJoints().map((joint: Node): string => joint.getName());
  const points: WornPoint[] = [];
  let skin: Material | null = null;
  for (const name of CONFIG.legs) {
    const node: Node = required(document.getRoot().listNodes().find((candidate: Node): boolean => candidate.getName() === name), name);
    const world: Matrix4 = new Matrix4().fromArray(node.getWorldMatrix());
    for (const part of required(node.getMesh(), `${name} mesh`).listPrimitives()) {
      if (part.getMaterial()?.getName() !== CONFIG.skin) continue;
      skin = part.getMaterial();
      const position: Accessor = required(part.getAttribute('POSITION'), 'positions');
      const joint: Accessor = required(part.getAttribute('JOINTS_0'), 'joints');
      const weight: Accessor = required(part.getAttribute('WEIGHTS_0'), 'weights');
      const placed: readonly Vector3[] = Array.from({ length: position.getCount() }, (_: unknown, index: number): Vector3 => new Vector3().fromArray(position.getElement(index, [])).applyMatrix4(world));
      for (const [index, at] of placed.entries()) {
        const shares: Map<string, number> = new Map<string, number>();
        const pull: readonly number[] = weight.getElement(index, []);
        for (const [slot, which] of joint.getElement(index, []).entries()) {
          const share: number = pull[slot] ?? 0;
          const bone: string = joints[which] ?? '';
          if (share > 0) shares.set(bone, (shares.get(bone) ?? 0) + share);
        }
        points.push({ at, shares });
      }
    }
  }
  const [red, green, blue, alpha] = required(skin, 'bare skin').getBaseColorFactor();
  return { soup: cornersOf([document], CONFIG.legs, (material: string): boolean => material === CONFIG.skin), points, colour: [red, green, blue, alpha], roughness: required(skin, 'bare skin').getRoughnessFactor() };
}

function held(part: ClothPart, worn: (at: Vector3) => Shares, jointOf: (name: string) => number): Skinned {
  const joints: number[] = [];
  const weights: number[] = [];
  for (let at: number = 0; at < part.positions.length; at += 3) {
    const shares = strongest(worn(new Vector3().fromArray(part.positions, at)));
    for (let slot: number = 0; slot < CONFIG.influences; slot += 1) {
      const [joint, share] = shares[slot] ?? [null, 0];
      joints.push(joint === null ? 0 : jointOf(joint));
      weights.push(share);
    }
  }
  return { ...part, joints, weights };
}

function joined(parts: readonly Skinned[]): Skinned {
  const whole: Skinned = { material: CONFIG.material, positions: [], normals: [], uvs: [], indices: [], joints: [], weights: [] };
  for (const part of parts) {
    const first: number = whole.positions.length / 3;
    for (const index of part.indices) whole.indices.push(first + index);
    for (const key of ['positions', 'normals', 'uvs', 'joints', 'weights'] as const) for (const value of part[key]) whole[key].push(value);
  }
  return whole;
}

async function main(): Promise<void> {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const io: NodeIO = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const [body, wardrobe, first] = await Promise.all([io.read(CONFIG.body), io.read(CONFIG.wardrobe), io.read(CONFIG.first)]);
  const legs: BareLegs = bareLegs(wardrobe);
  const worn: (at: Vector3) => Shares = wornShares(legs.points);
  const skin = bareSkeleton(body);
  const names: readonly string[] = skin.listJoints().map((joint: Node): string => joint.getName());
  const jointOf = (name: string): number => {
    const index: number = names.indexOf(name);
    if (index < 0) throw new Error(`No joint ${name}`);
    return index;
  };
  const sides: readonly LegSide[] = ['left', 'right'];
  const picture: Buffer = await sharp(netPixels(CONFIG.pixels), { raw: { width: CONFIG.pixels, height: CONFIG.pixels, channels: 3 } }).png({ compressionLevel: 9 }).toBuffer();
  const texture = body.createTexture('fishnet').setImage(new Uint8Array(picture)).setMimeType('image/png');
  const material: Material = body.createMaterial(CONFIG.material).setBaseColorFactor([...legs.colour]).setRoughnessFactor(legs.roughness).setMetallicFactor(0).setBaseColorTexture(texture);
  const root = body.getRoot();
  const buffer: GltfBuffer = required(root.listBuffers()[0], 'buffer');
  const scene = required(root.listScenes()[0], 'scene');
  const report: readonly string[] = CUTS.map(({ piece, boots }: NetCut): string => {
    const boot: Soup = cornersOf([wardrobe, first], boots, (name: string): boolean => name !== CONFIG.skin);
    const net: Skinned = joined(sides.map((side: LegSide): Skinned => held(netLeg(legs.soup, { side, top: CONFIG.top, floor: CONFIG.floor, boot, material: CONFIG.material }), worn, jointOf)));
    scene.addChild(body.createNode(piece).setMesh(body.createMesh(piece).addPrimitive(primitiveOf(body, buffer, net, material))).setSkin(skin));
    return `${piece}: ${net.indices.length / 3} triangles`;
  });
  await body.transform(prune());
  compress(body);
  await io.write(CONFIG.out, body);
  process.stdout.write(`${report.join('\n')}\nWrote ${CONFIG.out}: ${Math.round(statSync(CONFIG.out).size / 1024)} KB\n`);
}

if (import.meta.main) await main();
