import type { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { statSync } from 'node:fs';
import type { Encode } from './model-size.ts';
import { cwebpEncoder, modelFiles, repackPictures, snapGeometry, STEPS } from './model-size.ts';

const USAGE: string = 'usage: node tools/repack-models.ts <quality 1-100> <model.glb> [<model.glb> ...]';
const KILOBYTE: number = 1024;

async function repack(io: NodeIO, path: string, encode: Encode): Promise<void> {
  const before: number = statSync(path).size;
  const document: Document = await io.read(path);
  const pictures: number = repackPictures(document, null, encode);
  snapGeometry(document, STEPS.computer);
  document.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(path, document);
  console.log(`${path}: ${Math.round(before / KILOBYTE)} KB -> ${Math.round(statSync(path).size / KILOBYTE)} KB, ${pictures} pictures encoded again`);
}

async function main(): Promise<void> {
  const [qualityText, ...paths]: readonly string[] = process.argv.slice(2);
  const quality: number = Number(qualityText);
  if (!(quality >= 1 && quality <= 100) || paths.length === 0) {
    console.error(USAGE);
    process.exit(2);
  }
  const io: NodeIO = await modelFiles();
  const encode: Encode = cwebpEncoder(quality);
  await Promise.all(paths.map((path: string): Promise<void> => repack(io, path, encode)));
}

await main();
