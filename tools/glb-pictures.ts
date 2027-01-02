import type { Fields } from '../sim/content/read.ts';
import { each, fields, items, nullableText, numeric } from '../sim/content/read.ts';
import { isLosslessWebp } from './webp-kind.ts';

const GLB = {
  jsonSizeAt: 12,
  jsonAt: 20,
  chunkHead: 8,
  png: 'image/png',
} as const;

export interface LosslessPicture {
  readonly name: string;
  readonly bytes: number;
}

export function losslessPictures(glb: Uint8Array): readonly LosslessPicture[] {
  const jsonSize: number = new DataView(glb.buffer, glb.byteOffset, glb.byteLength).getUint32(GLB.jsonSizeAt, true);
  const root: Fields = fields(JSON.parse(new TextDecoder().decode(glb.subarray(GLB.jsonAt, GLB.jsonAt + jsonSize))), 'glb');
  if (root['images'] === undefined) return [];
  const views: readonly unknown[] = items(root['bufferViews'], 'glb.bufferViews');
  const start: number = GLB.jsonAt + jsonSize + GLB.chunkHead;
  return each(root['images'], 'glb.images', (entry: unknown, where: string): LosslessPicture | null => {
    const image: Fields = fields(entry, where);
    if (image['bufferView'] === undefined) return null;
    const held: Fields = fields(views[numeric(image, 'bufferView', where)], `${where}.bufferView`);
    const from: number = start + (held['byteOffset'] === undefined ? 0 : numeric(held, 'byteOffset', where));
    const picture: Uint8Array = glb.subarray(from, from + numeric(held, 'byteLength', where));
    const lossless: boolean = image['mimeType'] === GLB.png || isLosslessWebp(picture);
    return lossless ? { name: nullableText(image, 'name', where) ?? where, bytes: picture.length } : null;
  }).filter((picture: LosslessPicture | null): picture is LosslessPicture => picture !== null);
}
