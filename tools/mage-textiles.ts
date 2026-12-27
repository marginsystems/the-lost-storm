import type { Document, Material, Primitive, Texture } from '@gltf-transform/core';
import { EXTTextureWebP } from '@gltf-transform/extensions';
import sharp from 'sharp';
import { Matrix4, Vector3 } from 'three';
import { required } from './mage-worn-parts.ts';

export type Textile = 'twill' | 'satin' | 'braid' | 'hose' | 'patent' | 'brass' | 'skin' | 'leather' | 'mail' | 'iron';
type Pattern = 'steel' | 'loom' | 'grain' | 'links';

interface Finish {
  readonly pattern: Pattern;
  readonly normal: number;
  readonly roughness: number;
  readonly variation: number;
}

interface Swatch {
  readonly color: Uint8Array;
  readonly normal: Uint8Array;
  readonly heights: Float32Array;
}

const FABRICS: Readonly<Record<Textile, Finish>> = {
  twill: { pattern: 'loom', normal: 0.55, roughness: 0.74, variation: 0.15 },
  satin: { pattern: 'loom', normal: 0.16, roughness: 0.41, variation: 0.12 },
  braid: { pattern: 'loom', normal: 0.72, roughness: 0.52, variation: 0.16 },
  hose: { pattern: 'loom', normal: 0.22, roughness: 0.62, variation: 0.09 },
  patent: { pattern: 'grain', normal: 0.12, roughness: 0.29, variation: 0.05 },
  iron: { pattern: 'steel', normal: 0.14, roughness: 0.474, variation: 0.19 },
  brass: { pattern: 'grain', normal: 0.26, roughness: 0.36, variation: 0.1 },
  skin: { pattern: 'grain', normal: 0.07, roughness: 0.7, variation: 0.04 },
  leather: { pattern: 'grain', normal: 0.8, roughness: 0.52, variation: 0.19 },
  mail: { pattern: 'links', normal: 0.85, roughness: 0.45, variation: 0.23 },
};

const TILE = { size: 1024, turns: 2 * Math.PI, strength: 1.25, repeats: 5.4, quality: 96, minSpan: 0.001 } as const;

function patternHeight(pattern: Pattern, u: number, v: number): number {
  const x: number = u * TILE.turns;
  const y: number = v * TILE.turns;
  switch (pattern) {
    case 'loom': {
      const warp: number = Math.cos(128 * x);
      const weft: number = Math.cos(128 * y);
      const twill: number = Math.sin(32 * (x - y));
      const seed: number = Math.cos(4 * x) + Math.cos(4 * y);
      const diamond: number = Math.exp(-((Math.abs(seed) - 0.24) ** 2) * 140);
      const star: number = Math.cos(4 * x) ** 16 * Math.cos(4 * y) ** 2 + Math.cos(4 * y) ** 16 * Math.cos(4 * x) ** 2;
      return 0.16 * (warp + weft + twill * (warp - weft)) + 0.14 * twill + 0.32 * diamond + 0.22 * star;
    }
    case 'steel': {
      const broad: number = Math.sin(4 * x + 3 * y + Math.sin(6 * y)) + Math.cos(5 * y - 6 * x + Math.sin(3 * x));
      const stroke: number = Math.sin(87 * x + 2 * Math.sin(y * 2) + 3 * y) + Math.sin(119 * x - 5 * y + Math.sin(8 * y));
      return 0.13 * broad + 0.037 * stroke + 0.18 * patternHeight('grain', u, v);
    }
    case 'grain':
      return 0.19 * Math.sin(35 * x + 9 * y + 4 * Math.sin(6 * y + 2 * x)) + 0.13 * Math.sin(47 * y - 20 * x + 5 * Math.sin(12 * x + 3 * y)) + 0.1 * Math.sin(93 * x + 57 * y + 2 * Math.sin(33 * y)) + 0.09 * Math.sin(139 * y - 53 * x + 3 * Math.sin(36 * x));
    case 'links': {
      const row: number = v * 64;
      const across: number = u * 48 + Math.round(row) * 0.5;
      const ring: number = Math.hypot((across - Math.round(across)) * 1.1, row - Math.round(row));
      return Math.exp(-((ring - 0.34) ** 2) * 98) - 0.48;
    }
  }
  throw new Error('Unknown weave');
}

export function textilePixels(pattern: Pattern, size: number): { readonly heights: Float32Array; readonly color: Uint8Array; readonly normal: Uint8Array } {
  const heights = Float32Array.from({ length: size * size }, (_: unknown, i: number): number => patternHeight(pattern, (i % size) / size, Math.floor(i / size) / size));
  const color: Uint8Array = new Uint8Array(heights.length * 3);
  const normal: Uint8Array = new Uint8Array(heights.length * 3);
  const h = (x: number, y: number): number => heights[((y + size) % size) * size + ((x + size) % size)] ?? 0;
  for (let y: number = 0; y < size; y += 1) {
    for (let x: number = 0; x < size; x += 1) {
      const dx: number = (h(x - 1, y) - h(x + 1, y)) * TILE.strength;
      const dy: number = (h(x, y + 1) - h(x, y - 1)) * TILE.strength;
      const factor: number = 127.5 / Math.hypot(dx, dy, 1);
      const index: number = (y * size + x) * 3;
      normal[index] = Math.round(127.5 + factor * dx);
      normal[index + 1] = Math.round(127.5 + factor * dy);
      normal[index + 2] = Math.round(127.5 + factor);
      const value: number = h(x, y);
      const shade: number = pattern === 'links' ? 193 + value * 116 : pattern === 'grain' ? 254 + value * 5 : 246 + value * 22;
      color.fill(Math.min(255, Math.round(shade)), index, index + 3);
    }
  }
  return { heights, color, normal };
}

async function encode(pixels: Uint8Array): Promise<Uint8Array> {
  const image: Buffer = await sharp(pixels, { raw: { width: TILE.size, height: TILE.size, channels: 3 } }).webp({ quality: TILE.quality }).toBuffer();
  return new Uint8Array(image);
}

async function swatch(pattern: Pattern): Promise<Swatch> {
  const { heights, color, normal } = textilePixels(pattern, TILE.size);
  const [base, relief] = await Promise.all([encode(color), encode(normal)]);
  return { heights, color: base, normal: relief };
}

async function finishMap(textile: Textile, heights: Float32Array): Promise<Uint8Array> {
  const { roughness, variation } = FABRICS[textile];
  const pixels: Uint8Array = new Uint8Array(heights.length * 3).fill(255);
  for (const [index, height] of heights.entries()) pixels[index * 3 + 1] = Math.round(255 * (roughness - variation * height));
  return encode(pixels);
}

function project(document: Document, part: Primitive, world: Matrix4): void {
  const uv = part.getAttribute('TEXCOORD_0');
  if (uv !== null && uv.getMin([]).every((low: number, i: number): boolean => (uv.getMax([])[i] ?? low) - low > TILE.minSpan)) return;
  const position = required(part.getAttribute('POSITION'), 'position');
  const coordinates: Float32Array = new Float32Array(position.getCount() * 2);
  for (let i: number = 0; i < position.getCount(); i += 1) {
    const point: Vector3 = new Vector3().fromArray(position.getElement(i, [])).applyMatrix4(world);
    coordinates[2 * i] = (point.x + 0.65 * point.z) * TILE.repeats;
    coordinates[2 * i + 1] = (point.y - 0.36 * point.z) * TILE.repeats;
  }
  part.setAttribute('TEXCOORD_0', document.createAccessor().setType('VEC2').setArray(coordinates).setBuffer(position.getBuffer()));
}

export async function dressMaterials(document: Document, materials: ReadonlyMap<string, Material>, finishes: Readonly<Record<string, Textile>>): Promise<void> {
  const kinds: readonly Textile[] = [...new Set(Object.values(finishes))];
  if (kinds.length === 0) return;
  document.createExtension(EXTTextureWebP).setRequired(true);
  const patterns: readonly Pattern[] = [...new Set(kinds.map((kind: Textile): Pattern => FABRICS[kind].pattern))];
  const samples: readonly Swatch[] = await Promise.all(patterns.map(swatch));
  const sampleOf = (pattern: Pattern): Swatch => required(samples[patterns.indexOf(pattern)], pattern);
  const roughness: readonly Uint8Array[] = await Promise.all(kinds.map((kind: Textile): Promise<Uint8Array> => finishMap(kind, sampleOf(FABRICS[kind].pattern).heights)));
  const texture = (name: string, image: Uint8Array): Texture => document.createTexture(name).setImage(image).setMimeType('image/webp');
  const color: Texture[] = patterns.map((pattern: Pattern): Texture => texture(`${pattern}_color`, sampleOf(pattern).color));
  const relief: Texture[] = patterns.map((pattern: Pattern): Texture => texture(`${pattern}_normal`, sampleOf(pattern).normal));
  const maps: Texture[] = kinds.map((kind: Textile, i: number): Texture => texture(`${kind}_roughness`, required(roughness[i], kind)));
  const dressed: Set<Material> = new Set();
  for (const [name, textile] of Object.entries(finishes)) {
    const material = required(materials.get(name), name);
    const { pattern, normal } = FABRICS[textile];
    const index: number = patterns.indexOf(pattern);
    const previous: Texture | null = material.getBaseColorTexture();
    const [width, height] = previous?.getSize() ?? [0, 0];
    const base: Texture = required(color[index], pattern);
    if (Math.min(width, height) < TILE.size || previous?.getName() === base.getName()) material.setBaseColorTexture(base);
    material.setNormalTexture(required(relief[index], pattern)).setNormalScale(normal).setMetallicRoughnessTexture(required(maps[kinds.indexOf(textile)], textile)).setRoughnessFactor(1);
    material.setExtras({ ...material.getExtras(), heroSurface: true, ...(textile === 'skin' ? { wardrobeSkin: true } : {}) });
    dressed.add(material);
  }
  for (const node of document.getRoot().listNodes()) {
    for (const part of node.getMesh()?.listPrimitives() ?? []) {
      const look = part.getMaterial();
      if (look !== null && dressed.has(look)) project(document, part, new Matrix4().fromArray(node.getWorldMatrix()));
    }
  }
}
