import type { Document, Mesh, Node, NodeIO, Primitive } from '@gltf-transform/core';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import { readFileSync, statSync } from 'node:fs';
import { modelFiles } from './model-size.ts';

export const SPLIT_HAIR = {
  frames: ['man', 'woman'],
  folder: 'public/models/wear',
  short: 'hair.glb',
  long: 'long_hair.glb',
  longMaterial: 'MI_Hair_2',
  kilobyte: 1024,
} as const;

function usesLong(node: Node): boolean {
  const mesh: Mesh | null = node.getMesh();
  return mesh !== null && mesh.listPrimitives().some((part: Primitive): boolean => part.getMaterial()?.getName() === SPLIT_HAIR.longMaterial);
}

export async function keepHair(document: Document, long: boolean): Promise<readonly string[]> {
  const styles: readonly Node[] = document.getRoot().listNodes().filter((node: Node): boolean => node.getMesh() !== null);
  for (const style of styles) {
    if (usesLong(style) === long) continue;
    style.getMesh()?.dispose();
    style.dispose();
  }
  for (const material of document.getRoot().listMaterials()) {
    if (!material.listParents().some((parent): boolean => parent.propertyType === 'Primitive')) material.dispose();
  }
  await document.transform(prune({ keepLeaves: true, keepAttributes: true, keepSolidTextures: true }));
  document.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  return document.getRoot().listNodes().filter((node: Node): boolean => node.getMesh() !== null).map((node: Node): string => node.getName());
}

async function split(io: NodeIO, frame: string): Promise<void> {
  const whole: string = `${SPLIT_HAIR.folder}/${frame}/${SPLIT_HAIR.short}`;
  const source: Uint8Array = readFileSync(whole);
  const documents: readonly Document[] = [await io.readBinary(source), await io.readBinary(source)];
  const [short, long]: readonly (Document | undefined)[] = documents;
  if (short === undefined || long === undefined) return;
  const longStyles: readonly string[] = await keepHair(long, true);
  if (longStyles.length === 0) {
    console.log(`${whole}: already without long hair`);
    return;
  }
  await keepHair(short, false);
  const lengths: string = `${SPLIT_HAIR.folder}/${frame}/${SPLIT_HAIR.long}`;
  await io.write(lengths, long);
  await io.write(whole, short);
  const size = (path: string): number => Math.round(statSync(path).size / SPLIT_HAIR.kilobyte);
  console.log(`${whole}: ${Math.round(source.byteLength / SPLIT_HAIR.kilobyte)} KB -> ${size(whole)} KB, and ${size(lengths)} KB in ${SPLIT_HAIR.long}`);
}

if (import.meta.main) {
  const io: NodeIO = await modelFiles();
  await Promise.all(SPLIT_HAIR.frames.map((frame: string): Promise<void> => split(io, frame)));
}
