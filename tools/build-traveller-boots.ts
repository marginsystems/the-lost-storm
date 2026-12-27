import { PropertyType, type Document, type Material, type Mesh, type Node } from '@gltf-transform/core';
import { dedup, prune } from '@gltf-transform/functions';
import { compress, facesOf, garments, held, joined, jointIn, primitiveOf, required, wornShares, type Skinned } from './mage-worn-parts.ts';
import { modelFiles } from './model-size.ts';
import { bootWeights, travellerBoots, type BootCut } from './traveller-boots.ts';
import { trousers, trouserWeights } from './traveller-trousers.ts';

const PEASANT: string = 'public/models/wear/man/peasant.glb';
const RANGER: string = 'public/models/wear/man/ranger.glb';
const BOOTS: string = 'Traveller_Feet';

function fittedMesh(document: Document, source: Node, name: string): Mesh {
  const root = document.getRoot();
  const old: Node | undefined = root.listNodes().find((item: Node): boolean => item.getName() === name);
  const node: Node = old ?? document.createNode(name).setSkin(source.getSkin());
  if (old === undefined) required(root.listScenes()[0], 'scene').addChild(node);
  const mesh = document.createMesh(name);
  node.setMesh(mesh);
  return mesh;
}

export function makeBoots(document: Document, peasant: Document): void {
  const root = document.getRoot();
  const node = required(root.listNodes().find((item: Node): boolean => item.getName() === BOOTS || item.getName() === 'Road_Boots'), BOOTS).setName(BOOTS);
  const mesh = required(node.getMesh(), BOOTS).setName(BOOTS);
  const joints: string[] = required(node.getSkin(), BOOTS).listJoints().map((joint: Node): string => joint.getName());
  const buffer = required(root.listBuffers()[0], 'buffer');
  for (const part of mesh.listPrimitives()) mesh.removePrimitive(part);
  const ankle: Mesh = fittedMesh(document, node, 'Traveller_Ankle');
  const cuts: BootCut[] = travellerBoots();
  for (const key of new Set(cuts.map(({ cloth }: BootCut): string => cloth.material))) {
    const pieces: BootCut[] = cuts.filter(({ cloth }: BootCut): boolean => cloth.material === key);
    const material = required(root.listMaterials().find((fabric: Material): boolean => fabric.getName() === key), key);
    const geometry = joined(key, pieces.map(({ cloth }: BootCut): Skinned => held(cloth, bootWeights, (name: string): number => jointIn(joints, name))));
    const tones = new Float32Array(pieces.flatMap(({ colours }: BootCut): readonly number[] => colours));
    const prim = primitiveOf(document, buffer, geometry, material);
    prim.setAttribute('COLOR_0', document.createAccessor().setArray(tones).setType('VEC3').setBuffer(buffer));
    mesh.addPrimitive(prim);
    if (key !== 'lining') ankle.addPrimitive(prim);
  }
  const { cloth, colours } = trousers();
  const weights = trouserWeights(wornShares(facesOf(garments(peasant, ['Peasant_Legs'], 'MI_Peasant'))));
  const weave = required(root.listMaterials().find((fabric: Material): boolean => fabric.getName() === cloth.material), 'twill');
  const part = primitiveOf(document, buffer, held(cloth, weights, (name: string): number => jointIn(joints, name)), weave);
  part.setAttribute('COLOR_0', document.createAccessor().setArray(new Float32Array(colours)).setType('VEC3').setBuffer(buffer));
  fittedMesh(document, node, 'Traveller_Legs').addPrimitive(part);
}

async function main(): Promise<void> {
  const io = await modelFiles();
  const document = await io.read(RANGER);
  makeBoots(document, await io.read(PEASANT));
  await document.transform(prune({ keepLeaves: true }), dedup({ propertyTypes: [PropertyType.ACCESSOR] }));
  compress(document);
  await io.write(RANGER, document);
}

if (import.meta.main) await main();
