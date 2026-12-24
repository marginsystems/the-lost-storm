import type { Accessor, Buffer as GltfBuffer, Document, Node, Primitive } from '@gltf-transform/core';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { statSync } from 'node:fs';
import type { Vector3 } from 'three';
import { midriffOf } from './mage-midriff.ts';
import { pointAt, type Sheet } from './mage-piping-shape.ts';
import { blank, byteWeights, compress, evened, facesOf, garments, required, soupOf, strongest, wornShares, type Shares, type WornFace } from './mage-worn-parts.ts';

const CONFIG = {
  model: 'public/models/characters/dawn-mage.glb',
  wardrobe: 'public/models/wear/mage/wardrobe.glb',
  body: 'body',
  skin: 'skin',
  stomach: 'Mage_Plate_Royal_Under',
  torso: { low: 1.1, high: 1.2 },
  middle: 0.03,
  tone: 0.012,
  slots: [0, 1, 2, 3],
} as const;

function sheetOf(part: Primitive): Sheet {
  const position: Accessor = required(part.getAttribute('POSITION'), 'positions');
  const order: Accessor = required(part.getIndices(), 'indices');
  return {
    positions: Array.from({ length: position.getCount() }, (_: unknown, index: number): readonly number[] => position.getElement(index, [])).flat(),
    indices: Array.from({ length: order.getCount() }, (_: unknown, slot: number): number => order.getScalar(slot)),
  };
}

function isTorso(part: Primitive): boolean {
  const heights: readonly number[] = sheetOf(part).positions.filter((_: number, index: number): boolean => index % 3 === 1);
  return part.getMaterial()?.getName() === CONFIG.skin && Math.min(...heights) < CONFIG.torso.low && Math.max(...heights) > CONFIG.torso.high;
}

function longer(document: Document, buffer: GltfBuffer, source: Accessor, more: readonly (readonly number[])[]): Accessor {
  const count: number = source.getCount();
  const made: Accessor = document.createAccessor(source.getName()).setType(source.getType()).setArray(blank(source.getArray(), (count + more.length) * source.getElementSize())).setNormalized(source.getNormalized()).setSparse(source.getSparse()).setBuffer(buffer);
  for (let index: number = 0; index < count; index += 1) made.setElement(index, source.getElement(index, []));
  for (const [index, element] of more.entries()) made.setElement(count + index, [...element]);
  return made;
}

async function main(): Promise<void> {
  const [source = CONFIG.model, target = source]: readonly string[] = process.argv.slice(2);
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const io: NodeIO = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const before: number = statSync(source).size;
  const [document, wardrobe]: readonly [Document, Document] = await Promise.all([io.read(source), io.read(CONFIG.wardrobe)]);
  const buffer: GltfBuffer = required(document.getRoot().listBuffers()[0], 'buffer');
  const node: Node = required(document.getRoot().listNodes().find((candidate: Node): boolean => candidate.getName() === CONFIG.body), CONFIG.body);
  const joints: readonly string[] = required(node.getSkin(), 'skin').listJoints().map((joint: Node): string => joint.getName());
  const torso: Primitive = required(required(node.getMesh(), CONFIG.body).listPrimitives().find(isTorso), 'torso');
  const stomach: readonly WornFace[] = facesOf(garments(wardrobe, [CONFIG.stomach], CONFIG.skin));
  const { from, down, positions, normals, indices } = midriffOf(sheetOf(torso), soupOf(stomach));
  const worn: (at: Vector3) => Shares = evened(wornShares(stomach), CONFIG.middle);
  const pulls: readonly (readonly (readonly [string, number])[])[] = from.map((_: number, index: number): readonly (readonly [string, number])[] => strongest(worn(pointAt(positions, index))));
  const jointAt = (name: string): number => {
    const at: number = joints.indexOf(name);
    if (at < 0) throw new Error(`No joint ${name}`);
    return at;
  };
  const map: Accessor = required(torso.getAttribute('TEXCOORD_0'), 'map');
  const added: Readonly<Record<string, readonly (readonly number[])[]>> = {
    POSITION: from.map((_: number, index: number): readonly number[] => pointAt(positions, index).toArray()),
    NORMAL: from.map((_: number, index: number): readonly number[] => pointAt(normals, index).toArray()),
    TEXCOORD_0: from.map((corner: number, index: number): readonly number[] => {
      const [u = 0, v = 0]: readonly number[] = map.getElement(corner, []);
      return [u, v - CONFIG.tone * (down[index] ?? 0)];
    }),
    JOINTS_0: pulls.map((shares: readonly (readonly [string, number])[]): readonly number[] => CONFIG.slots.map((slot: number): number => (shares[slot] === undefined ? 0 : jointAt(shares[slot][0])))),
    WEIGHTS_0: pulls.map((shares: readonly (readonly [string, number])[]): readonly number[] => byteWeights(CONFIG.slots.map((slot: number): number => shares[slot]?.[1] ?? 0))),
  };
  const still: readonly (readonly number[])[] = from.map((): readonly number[] => [0, 0, 0]);
  const was: Set<Accessor> = new Set<Accessor>();
  const swap = (owner: Primitive | ReturnType<Primitive['listTargets']>[number], more: (name: string) => readonly (readonly number[])[]): void => {
    for (const name of owner.listSemantics()) {
      const old: Accessor = required(owner.getAttribute(name), name);
      was.add(old);
      owner.setAttribute(name, longer(document, buffer, old, more(name)));
    }
  };
  swap(torso, (name: string): readonly (readonly number[])[] => required(added[name], name));
  for (const face of torso.listTargets()) swap(face, (): readonly (readonly number[])[] => still);
  const order: Accessor = required(torso.getIndices(), 'indices');
  was.add(order);
  torso.setIndices(longer(document, buffer, order, indices.map((corner: number): readonly number[] => [corner])));
  for (const old of was) if (old.listParents().every((parent): boolean => parent === document.getRoot())) old.dispose();
  compress(document);
  await io.write(target, document);
  process.stdout.write(`Her skin goes on by ${from.length} corners and ${indices.length / 3} triangles\nRebuilt ${target}: ${Math.round(before / 1024)} KB -> ${Math.round(statSync(target).size / 1024)} KB\n`);
}

if (import.meta.main) await main();
