import type { Document, GLTF, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { PHONE_COPIED, PHONE_MODELS, phoneCopyOf } from '../src/mobile/phone-models.ts';
import type { Encode } from './model-size.ts';
import { cwebpEncoder, modelFiles, repackPictures, snapGeometry, STEPS } from './model-size.ts';

export const PHONE_COPY = {
  publicFolder: join(import.meta.dirname, '..', 'public'),
  mark: 'copiedFrom',
  quality: 88,
  kilobyte: 1024,
} as const;

export function sourceMark(original: Uint8Array): string {
  const settings: string = JSON.stringify([PHONE_MODELS.longestEdge, PHONE_COPY.quality, STEPS.phone]);
  return createHash('sha256').update(settings).update(original).digest('hex');
}

export function markOf(copy: GLTF.IGLTF): string | null {
  const mark: unknown = copy.extras?.[PHONE_COPY.mark];
  return typeof mark === 'string' ? mark : null;
}

export function makePhoneCopy(document: Document, mark: string, encode: Encode): void {
  repackPictures(document, PHONE_MODELS.longestEdge, encode);
  snapGeometry(document, STEPS.phone);
  document.getRoot().setExtras({ ...document.getRoot().getExtras(), [PHONE_COPY.mark]: mark });
  document.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
}

async function refresh(io: NodeIO, path: string, encode: Encode): Promise<string> {
  const from: string = join(PHONE_COPY.publicFolder, path);
  const to: string = join(PHONE_COPY.publicFolder, phoneCopyOf(path));
  const mark: string = sourceMark(readFileSync(from));
  if (existsSync(to) && markOf((await io.readAsJSON(to)).json) === mark) return `${path}: its copy is current`;
  const document: Document = await io.read(from);
  makePhoneCopy(document, mark, encode);
  mkdirSync(dirname(to), { recursive: true });
  await io.write(to, document);
  return `${path}: ${Math.round(statSync(from).size / PHONE_COPY.kilobyte)} KB -> ${Math.round(statSync(to).size / PHONE_COPY.kilobyte)} KB`;
}

async function main(): Promise<void> {
  const io: NodeIO = await modelFiles();
  const encode: Encode = cwebpEncoder(PHONE_COPY.quality);
  for (const line of await Promise.all(PHONE_COPIED.map((path: string): Promise<string> => refresh(io, path, encode)))) console.log(line);
}

if (import.meta.main) await main();
