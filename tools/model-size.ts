import type { Accessor, Document, GLTF } from '@gltf-transform/core';
import { GLB_BUFFER, ImageUtils, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Size } from './shrink-size.ts';
import { shrunkSize } from './shrink-size.ts';

export type Steps = Readonly<Record<string, number>>;

export const STEPS: Readonly<Record<'computer' | 'phone', Steps>> = {
  computer: { POSITION: 2 ** 16, NORMAL: 2 ** 12, TEXCOORD_0: 2 ** 16, WEIGHTS_0: 2 ** 12 },
  phone: { POSITION: 2 ** 14, NORMAL: 2 ** 9, TEXCOORD_0: 2 ** 13, WEIGHTS_0: 2 ** 10 },
};

const PICTURE = {
  type: 'image/webp',
  worthwhile: 0.85,
  effort: '6',
} as const;

export type Encode = (image: Uint8Array, size: Size | null) => Uint8Array;

export async function modelFiles(): Promise<NodeIO> {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  return new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
}

export async function largePictureBytes(io: NodeIO, model: Uint8Array, longestEdge: number): Promise<number> {
  const { json, resources } = await io.binaryToJSON(model);
  const binary: Uint8Array | undefined = resources[GLB_BUFFER];
  if (binary === undefined) return 0;
  return (json.images ?? []).reduce((sum: number, image: GLTF.IImage): number => {
    const view: GLTF.IBufferView | undefined = image.bufferView === undefined ? undefined : json.bufferViews?.[image.bufferView];
    if (view === undefined) return sum;
    const start: number = view.byteOffset ?? 0;
    const size: Size | null = ImageUtils.getSize(binary.slice(start, start + view.byteLength), image.mimeType ?? '');
    return size !== null && Math.max(size[0], size[1]) > longestEdge ? sum + view.byteLength : sum;
  }, 0);
}

export function cwebpEncoder(quality: number): Encode {
  return (image: Uint8Array, size: Size | null): Uint8Array => {
    const folder: string = mkdtempSync(join(tmpdir(), 'model-size-'));
    const source: string = join(folder, 'picture');
    const output: string = join(folder, 'picture.webp');
    const resize: readonly string[] = size === null ? [] : ['-resize', String(size[0]), String(size[1])];
    try {
      writeFileSync(source, image);
      execFileSync('cwebp', ['-quiet', '-q', String(quality), '-m', PICTURE.effort, '-sharp_yuv', '-exact', ...resize, source, '-o', output]);
      return new Uint8Array(readFileSync(output));
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  };
}

export function repackPictures(document: Document, longestEdge: number | null, encode: Encode): number {
  let changed: number = 0;
  for (const texture of document.getRoot().listTextures()) {
    const image: Uint8Array | null = texture.getImage();
    if (image === null) continue;
    const size: Size | null = longestEdge === null ? null : ImageUtils.getSize(image, texture.getMimeType());
    const target: Size | null = longestEdge === null || size === null ? null : shrunkSize(size, longestEdge);
    if (longestEdge !== null && target === null) continue;
    const made: Uint8Array = encode(image, target);
    if (target === null && made.byteLength > image.byteLength * PICTURE.worthwhile) continue;
    texture.setImage(made).setMimeType(PICTURE.type).setURI(texture.getURI().replace(/\.(png|jpe?g)$/i, '.webp'));
    changed += 1;
  }
  if (changed > 0) document.createExtension(EXTTextureWebP).setRequired(true);
  return changed;
}

export function snapGeometry(document: Document, steps: Steps): void {
  const done: Set<Accessor> = new Set<Accessor>();
  const snap = (semantic: string, accessor: Accessor | null): void => {
    if (accessor === null || done.has(accessor)) return;
    done.add(accessor);
    const step: number | undefined = steps[semantic];
    const values: unknown = accessor.getArray();
    if (step === undefined || !(values instanceof Float32Array)) return;
    accessor.setArray(values.map((value: number): number => Math.round(value * step) / step));
  };
  for (const mesh of document.getRoot().listMeshes()) {
    for (const primitive of mesh.listPrimitives()) {
      for (const semantic of primitive.listSemantics()) snap(semantic, primitive.getAttribute(semantic));
      for (const target of primitive.listTargets()) for (const semantic of target.listSemantics()) snap(semantic, target.getAttribute(semantic));
    }
  }
}
