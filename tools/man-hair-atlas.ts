import type { Document, Material, Texture } from '@gltf-transform/core';
import sharp from 'sharp';

export const HAIR_COVERAGE: number = 1440 / 2048;

const ATLAS = {
  size: 2048,
  finishSize: 1024,
  quality: 95,
  height: 0.86,
  clump: 24,
  lock: 6,
  strand: 1.85,
  loose: 1.21,
  ridge: 0.55,
  smooth: 0.42,
  matte: 0.82,
} as const;

function hash(x: number, y: number): number {
  let bits: number = Math.imul(x, 18710891) ^ Math.imul(y, 46988311);
  bits = Math.imul(bits ^ (bits >>> 13), 198491317);
  return ((bits ^ (bits >>> 16)) >>> 0) / 4294967295 - 0.5;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

function noise(x: number, y: number): number {
  const i: number = Math.floor(x);
  const j: number = Math.floor(y);
  const u: number = smooth(x - i);
  const v: number = smooth(y - j);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
}

function fibre(x: number, y: number): number {
  const flow: number = x + 22 * noise(x / 98, y / 168) + 4 * noise(x / 46, y / 83);
  const group: number = noise(flow / ATLAS.clump, y / 200);
  const bend: number = flow + 5 * group;
  const lock: number = noise(bend / ATLAS.lock, y / 135);
  const thread: number = noise((bend + 1.8 * lock) / ATLAS.strand, y / 84);
  const stray: number = noise((flow + y * 0.05) / ATLAS.loose, y / 51);
  return group * 0.62 + lock * 0.89 + thread * 0.78 + stray * 0.42;
}

function byte(value: number): number {
  return Math.round(Math.min(255, Math.max(0, value)));
}

export function combAtlas(base: Uint8Array, relief: Uint8Array, size: number, locks: boolean): Uint8Array {
  const packed: Uint8Array = new Uint8Array(size * size * 3);
  const heights: Float32Array = Float32Array.from({ length: size * size }, (_: unknown, i: number): number => fibre(i % size, Math.floor(i / size) * (locks && i % size < size * 0.13 ? 7 : 1)));
  for (let i: number = 0; i < heights.length; i += 1) {
    const p: number = i * 3;
    const h: number = heights[i] ?? 0;
    const grain: number = h + 0.12 * hash(i, size);
    const overlay: boolean = i % size > size * 0.706 || (locks && i % size < size * 0.13);
    const cropped: boolean = overlay && i % size < size * 0.13;
    const value: number = cropped ? 164 + 43 * grain : (overlay ? 196 : (base[p] ?? 0) * 1.14 + 7) + (overlay ? 79 : 39) * grain;
    if (overlay) {
      relief[p] = 128;
      relief[p + 1] = 128;
      relief[p + 2] = 255;
    }
    const warmth: number = 0.08 * ((base[p] ?? 0) - (base[p + 2] ?? 0));
    base[p] = byte(value + 1.5 + warmth);
    base[p + 1] = byte(value);
    base[p + 2] = byte(value - 4 - warmth);
    const slopeU: number = (i % size === 0 ? h : heights[i - 1] ?? h) - (i % size === size - 1 ? h : heights[i + 1] ?? h);
    const slopeV: number = (heights[i + size] ?? h) - (heights[i - size] ?? h);
    const coefficient: number = ATLAS.ridge * (overlay ? 0.78 : 0.54);
    const nx: number = ((relief[p] ?? 128) / 127.5 - 1) * ATLAS.height + slopeU * coefficient;
    const ny: number = ((relief[p + 1] ?? 128) / 127.5 - 1) * ATLAS.height + slopeV * coefficient;
    const nz: number = Math.max(0.42, (relief[p + 2] ?? 255) / 127.5 - 1);
    const factor: number = 127.5 / Math.hypot(nx, ny, nz);
    relief[p] = byte(127.5 + nx * factor);
    relief[p + 1] = byte(127.5 + ny * factor);
    relief[p + 2] = byte(127.5 + nz * factor);
    packed[p] = 255;
    packed[p + 1] = byte(255 * Math.max(ATLAS.smooth, Math.min(ATLAS.matte, 0.66 - 0.165 * grain + (160 - value) * 0.0006)));
  }
  return packed;
}

async function decode(texture: Texture, width: number): Promise<Buffer> {
  const image: Uint8Array | null = texture.getImage();
  if (image === null) throw new Error('Missing hair image');
  const pixels = sharp(image).resize(width, ATLAS.size, { fit: 'fill' }).removeAlpha();
  if (width < ATLAS.size) pixels.extend({ right: ATLAS.size - width, extendWith: 'copy' });
  return pixels.raw().toBuffer();
}

async function encode(pixels: Uint8Array, size: number): Promise<Uint8Array> {
  const raw = { width: ATLAS.size, height: ATLAS.size, channels: 3 } as const;
  return sharp(pixels, { raw }).resize(size, size).webp({ quality: ATLAS.quality, smartSubsample: true }).toBuffer();
}

export async function paintHair(document: Document, material: Material): Promise<void> {
  const color: Texture | null = material.getBaseColorTexture();
  const normal: Texture | null = material.getNormalTexture();
  if (color === null || normal === null || material.getMetallicRoughnessTexture() !== null) throw new Error('Expected original hair maps');
  const roughness: Texture = document.createTexture(`${material.getName()}_finish`).setMimeType('image/webp');
  const cropped: boolean = material.getName() === 'MI_Hair_1';
  const width: number = cropped ? ATLAS.size : HAIR_COVERAGE * ATLAS.size;
  const [base, relief] = await Promise.all([decode(color, width), decode(normal, width)]);
  const packed: Uint8Array = combAtlas(base, relief, ATLAS.size, cropped);
  const [albedo, grooves, finish] = await Promise.all([encode(base, ATLAS.size), encode(relief, ATLAS.size), encode(packed, ATLAS.finishSize)]);
  color.setImage(albedo);
  normal.setImage(grooves);
  roughness.setImage(finish);
  material.setMetallicRoughnessTexture(roughness).setRoughnessFactor(1).setMetallicFactor(0);
  material.setExtras({ ...material.getExtras(), heroSurface: true });
}
