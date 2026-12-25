import type { Accessor, Document, Material, Mesh, Primitive, Texture } from '@gltf-transform/core';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FACE_PAINT, browColor, irisColor, scleraColor, skinColor, type Rgb } from './mage-face-paint.ts';
import { faceIndices, facePart, facePieces, pointAt, sculptMageFace, type FacePiece, type Point } from './mage-face-shape.ts';
import { eyePoint, paintPosition, sculptPortrait } from './mage-face-profile.ts';
import { cornea, eyeRoughness, hairRoughness, portraitSurface, skinNormal } from './mage-face-surface.ts';
import { softenMageFace } from './mage-face-soft.ts';
import { encodePng } from './zone-overlay.ts';

const CONFIG = {
  model: 'public/models/characters/dawn-mage.glb',
  headSize: 2048,
  eyeSize: 1024,
  lidShape: 'close_eyes',
  bleed: 10,
  surfaceSize: 1024,
  hairSize: 2048,
} as const;

type Painter = (point: Point, u: number, v: number, was: Rgb, piece: FacePiece, travel: number) => Rgb;

interface Picture {
  readonly size: number;
  readonly rgb: Uint8Array;
}

interface Corner {
  readonly at: Point;
  readonly u: number;
  readonly v: number;
  readonly travel: number;
  readonly piece: FacePiece;
}

function decode(image: Uint8Array, folder: string, stem: string, size: number): Uint8Array {
  const source: string = join(folder, `${stem}-was`);
  const plain: string = join(folder, `${stem}-was.ppm`);
  writeFileSync(source, image);
  const isWebp: boolean = image[0] === 0x52;
  if (isWebp) execFileSync('dwebp', ['-quiet', '-ppm', source, '-o', plain]);
  else {
    const passing: string = join(folder, `${stem}-was.webp`);
    execFileSync('cwebp', ['-quiet', '-lossless', '-exact', '-noalpha', source, '-o', passing]);
    execFileSync('dwebp', ['-quiet', '-ppm', passing, '-o', plain]);
  }
  const bytes: Buffer = readFileSync(plain);
  const pixels: Uint8Array = new Uint8Array(bytes.subarray(bytes.length - size * size * 3));
  if (pixels.length !== size * size * 3) throw new Error(`Unexpected ${stem} size`);
  return pixels;
}

function spread(picture: Picture, painted: Uint8Array): void {
  const { size, rgb } = picture;
  let edge: Uint8Array = painted;
  for (let pass: number = 0; pass < CONFIG.bleed; pass += 1) {
    const next: Uint8Array = new Uint8Array(edge);
    for (let at: number = 0; at < size * size; at += 1) {
      if (edge[at] === 1) continue;
      const column: number = at % size;
      const from: number = column > 0 && edge[at - 1] === 1 ? at - 1
        : column < size - 1 && edge[at + 1] === 1 ? at + 1
          : edge[at - size] === 1 ? at - size : at + size;
      if (edge[from] !== 1) continue;
      for (let channel: number = 0; channel < 3; channel += 1) rgb[at * 3 + channel] = rgb[from * 3 + channel] ?? 0;
      next[at] = 1;
    }
    edge = next;
  }
}

function lidTravel(part: Primitive, name: string, names: readonly unknown[]): (index: number) => number {
  const deltas: Accessor | null | undefined = part.listTargets()[names.indexOf(name)]?.getAttribute('POSITION');
  if (deltas === null || deltas === undefined) throw new Error(`Missing face shape ${name}`);
  const positions: Accessor | null = part.getAttribute('POSITION');
  if (positions === null) throw new Error('Face part has no surface');
  return (index: number): number => {
    const [at, by]: readonly [Point, Point] = [pointAt(positions, index), pointAt(deltas, index)];
    const [from, to]: readonly [Point, Point] = [paintPosition(at), paintPosition([at[0] + by[0], at[1] + by[1], at[2] + by[2]])];
    return Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
  };
}

function paint(part: Primitive, picture: Picture, painter: Painter, travelOf: (index: number) => number): void {
  const { size, rgb } = picture;
  const positions: Accessor | null = part.getAttribute('POSITION');
  const uv: Accessor | null = part.getAttribute('TEXCOORD_0');
  if (positions === null || uv === null) throw new Error('Face part has no surface');
  const indices: readonly number[] = faceIndices(part);
  const painted: Uint8Array = new Uint8Array(size * size);
  const pieces: readonly FacePiece[] = facePieces(part);
  const points: readonly Corner[] = Array.from({ length: positions.getCount() }, (_: unknown, index: number): Corner => {
    const [u = 0, v = 0]: number[] = uv.getElement(index, []);
    return { at: paintPosition(pointAt(positions, index)), u: u * size - 0.5, v: v * size - 0.5, travel: travelOf(index), piece: pieces[index] ?? 'other' };
  });
  for (let start: number = 0; start + 2 < indices.length; start += 3) {
    const [a, b, c] = [points[indices[start] ?? 0], points[indices[start + 1] ?? 0], points[indices[start + 2] ?? 0]];
    if (a === undefined || b === undefined || c === undefined) continue;
    const area: number = (b.u - a.u) * (c.v - a.v) - (c.u - a.u) * (b.v - a.v);
    if (Math.abs(area) < 1e-9) continue;
    const left: number = Math.max(0, Math.floor(Math.min(a.u, b.u, c.u)));
    const right: number = Math.min(size - 1, Math.ceil(Math.max(a.u, b.u, c.u)));
    const top: number = Math.max(0, Math.floor(Math.min(a.v, b.v, c.v)));
    const low: number = Math.min(size - 1, Math.ceil(Math.max(a.v, b.v, c.v)));
    for (let row: number = top; row <= low; row += 1) {
      for (let column: number = left; column <= right; column += 1) {
        const second: number = ((column - a.u) * (c.v - a.v) - (c.u - a.u) * (row - a.v)) / area;
        const third: number = ((b.u - a.u) * (row - a.v) - (column - a.u) * (b.v - a.v)) / area;
        const first: number = 1 - second - third;
        if (first < -0.001 || second < -0.001 || third < -0.001) continue;
        const mixed = (axis: 0 | 1 | 2): number => a.at[axis] * first + b.at[axis] * second + c.at[axis] * third;
        const at: number = row * size + column;
        if (painted[at] === 1) continue;
        const was: Rgb = [rgb[at * 3] ?? 0, rgb[at * 3 + 1] ?? 0, rgb[at * 3 + 2] ?? 0];
        const color: Rgb = painter([mixed(0), mixed(1), mixed(2)], (column + 0.5) / size, (row + 0.5) / size, was, a.piece, a.travel * first + b.travel * second + c.travel * third);
        for (const [channel, value] of color.entries()) rgb[at * 3 + channel] = Math.min(255, Math.max(0, Math.round(value)));
        painted[at] = 1;
      }
    }
  }
  spread(picture, painted);
}

const HEAD_PAINT: Readonly<Record<FacePiece, (point: Point, was: Rgb, travel: number) => Rgb>> = {
  skin: (point: Point, _was: Rgb, travel: number): Rgb => skinColor(point, travel),
  brow: browColor,
  lash: (): Rgb => FACE_PAINT.lash,
  tuft: (): Rgb => FACE_PAINT.lash,
  sclera: (point: Point): Rgb => scleraColor(point),
  lipLine: (): Rgb => FACE_PAINT.seam,
  other: (_point: Point, was: Rgb): Rgb => was,
};

function headPainter(point: Point, _u: number, _v: number, was: Rgb, piece: FacePiece, travel: number): Rgb {
  return HEAD_PAINT[piece](point, was, travel);
}

function eyePainter(_point: Point, u: number, v: number): Rgb {
  return irisColor(...eyePoint(u, v));
}

function repaint(document: Document, name: string, size: number, folder: string, painter: Painter): void {
  const part: Primitive = facePart(document, name);
  const material: Material | null = part.getMaterial();
  const texture: Texture | null = material?.getBaseColorTexture() ?? null;
  const image: Uint8Array | null = texture?.getImage() ?? null;
  if (texture === null || image === null) throw new Error(`Missing ${name}`);
  const wasSize: number = texture.getSize()?.[0] ?? 0;
  const picture: Picture = { size, rgb: wasSize === size ? decode(image, folder, name, size) : new Uint8Array(size * size * 3) };
  const mesh: Mesh | undefined = document.getRoot().listMeshes().find((entry: Mesh): boolean => entry.listPrimitives().includes(part));
  const names: unknown = mesh?.getExtras()['targetNames'];
  paint(part, picture, painter, lidTravel(part, CONFIG.lidShape, Array.isArray(names) ? names : []));
  encode(texture, name, picture, folder);
}

function encode(texture: Texture | null, name: string, picture: Picture, folder: string): void {
  if (texture === null) throw new Error(`Missing portrait texture ${name}`);
  const png: string = join(folder, `${name}.png`);
  const webp: string = join(folder, `${name}.webp`);
  writeFileSync(png, encodePng(picture.size, picture.size, picture.rgb));
  execFileSync('cwebp', ['-quiet', '-lossless', '-q', '55', '-m', '4', png, '-o', webp]);
  texture.setMimeType('image/webp').setURI(`${name}.webp`).setImage(new Uint8Array(readFileSync(webp)));
}

function finish(document: Document, folder: string): void {
  const head: Primitive = facePart(document, 'head_color');
  const skin: Material | null = head.getMaterial();
  const eyes: Material | null = facePart(document, 'eyes_color').getMaterial();
  const hair: Material | undefined = document.getRoot().listMaterials().find((material: Material): boolean => material.getName() === 'hair');
  const locks: Texture | null = hair?.getBaseColorTexture() ?? null;
  const color: Uint8Array | null = locks?.getImage() ?? null;
  if (skin === null || eyes === null || hair === undefined || color === null || locks?.getSize()?.[0] !== CONFIG.hairSize || locks.getSize()?.[1] !== CONFIG.hairSize) throw new Error('Missing portrait material');
  const strands: Uint8Array = decode(color, folder, 'hair', CONFIG.hairSize);
  const size: number = CONFIG.surfaceSize;
  const blank = (): Picture => ({ size, rgb: new Uint8Array(size * size * 3) });
  const sheen: Picture = blank();
  const skinSlope: Picture = blank();
  const eyeSlope: Picture = blank();
  const iris: Picture = blank();
  const hairGloss: Picture = blank();
  paint(head, sheen, (point: Point, _u: number, _v: number, _was: Rgb, piece: FacePiece): Rgb => portraitSurface(point, piece), (): number => 0);
  const field: Uint8Array = sheen.rgb;
  const row: number = 3 * size;
  for (let i: number = 0; i < size * size; i += 1) {
    const at: number = i * 3;
    const u: number = (i % size + 0.5) / size;
    const v: number = (Math.floor(i / size) + 0.5) / size;
    const h: number = (Math.floor(i / size) * 2 * CONFIG.hairSize + (i % size) * 2) * 3 + 1;
    const across: number = CONFIG.hairSize * 3;
    const light: number = ((strands[h] ?? 0) + (strands[h + 3] ?? 0) + (strands[h + across] ?? 0) + (strands[h + across + 3] ?? 0)) / 4;
    hairGloss.rgb[at + 1] = Math.round(255 * hairRoughness(light));
    iris.rgb[at + 1] = Math.round(255 * eyeRoughness(u, v));
    eyeSlope.rgb.set(cornea(u, v), at);
    const slope = (stride: number): number => (field[at - stride] ?? 0) - (field[at + stride] ?? 0);
    skinSlope.rgb.set(skinNormal(slope(3), -slope(row)), at);
  }
  for (let at: number = 0; at < field.length; at += 3) field[at] = 0;
  encode(skin.getMetallicRoughnessTexture(), 'head_roughness', sheen, folder);
  encode(skin.getNormalTexture(), 'head_normal', skinSlope, folder);
  encode(eyes.getMetallicRoughnessTexture(), 'eyes_roughness', iris, folder);
  encode(eyes.getNormalTexture(), 'eyes_normal', eyeSlope, folder);
  encode(hair.getMetallicRoughnessTexture(), 'hair_roughness', hairGloss, folder);
}

async function main(): Promise<void> {
  const [source = CONFIG.model, target = source]: readonly string[] = process.argv.slice(2);
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const io: NodeIO = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const folder: string = mkdtempSync(join(tmpdir(), 'mage-face-build-'));
  try {
    const document: Document = await io.read(source);
    const before: number = statSync(source).size;
    sculptMageFace(document);
    softenMageFace(document);
    sculptPortrait(document);
    repaint(document, 'head_color', CONFIG.headSize, folder, headPainter);
    repaint(document, 'eyes_color', CONFIG.eyeSize, folder, eyePainter);
    finish(document, folder);
    document.createExtension(EXTTextureWebP).setRequired(true);
    document.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
    await io.write(target, document);
    console.log(`Rebuilt ${target}: ${Math.round(before / 1024)} KB -> ${Math.round(statSync(target).size / 1024)} KB`);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

await main();
