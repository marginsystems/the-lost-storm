import { PropertyType, type Document, type Material, type Node } from '@gltf-transform/core';
import { dedup, prune } from '@gltf-transform/functions';
import { compress, held, joined, jointIn, primitiveOf, required, type Skinned } from './mage-worn-parts.ts';
import { modelFiles } from './model-size.ts';
import { bootWeights, travellerBoots, type BootCut } from './traveller-boots.ts';

const RANGER: string = 'public/models/wear/man/ranger.glb';
const BOOTS: string = 'Traveller_Feet';

export function makeBoots(document: Document): void {
  const root = document.getRoot();
  const node = required(root.listNodes().find((item: Node): boolean => item.getName() === BOOTS || item.getName() === 'Road_Boots'), BOOTS).setName(BOOTS);
  const mesh = required(node.getMesh(), BOOTS).setName(BOOTS);
  const joints: string[] = required(node.getSkin(), BOOTS).listJoints().map((joint: Node): string => joint.getName());
  const buffer = required(root.listBuffers()[0], 'buffer');
  for (const part of mesh.listPrimitives()) mesh.removePrimitive(part);
  const cuts: BootCut[] = travellerBoots();
  for (const key of new Set(cuts.map(({ cloth }: BootCut): string => cloth.material))) {
    const pieces: BootCut[] = cuts.filter(({ cloth }: BootCut): boolean => cloth.material === key);
    const material = required(root.listMaterials().find((fabric: Material): boolean => fabric.getName() === key), key);
    const geometry = joined(key, pieces.map(({ cloth }: BootCut): Skinned => held(cloth, bootWeights, (name: string): number => jointIn(joints, name))));
    const tones = new Float32Array(pieces.flatMap(({ colours }: BootCut): readonly number[] => colours));
    const prim = primitiveOf(document, buffer, geometry, material);
    prim.setAttribute('COLOR_0', document.createAccessor().setArray(tones).setType('VEC3').setBuffer(buffer));
    mesh.addPrimitive(prim);
  }
}

async function main(): Promise<void> {
  const io = await modelFiles();
  const document = await io.read(RANGER);
  makeBoots(document);
  await document.transform(prune({ keepLeaves: true }), dedup({ propertyTypes: [PropertyType.ACCESSOR] }));
  compress(document);
  await io.write(RANGER, document);
}

if (import.meta.main) await main();
