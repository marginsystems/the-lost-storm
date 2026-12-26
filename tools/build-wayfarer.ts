import type { Accessor, Document, Material, Mesh, Primitive, Texture } from '@gltf-transform/core';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { join } from 'node:path';
import { faceIndices, pointAt, unit, weldedNormals } from './mage-face-shape.ts';
import { expression, gaze, irisUV, restPoint, type EyeMove, type Expression, type Point, type Surface } from './wayfarer-sculpt.ts';
import { browFinish, eyeFinish, skinFinish, type Finish } from './wayfarer-paint.ts';
import { shapeBrows } from './wayfarer-brows.ts';

const ART = {
  model: 'public/models/characters/man.glb',
  size: 2048, details: 1024, bleed: 14, mm: 1000,
  lashesFrom: 0.8,
  normalStrength: 0.72,
  skin: 'T_Superhero_Male_Dark.png', normal: 'T_Superhero_Male_Normal.png',
} as const;

const LOOKS: readonly EyeMove[] = ['eyes_look_left', 'eyes_look_right', 'eyes_look_up', 'eyes_look_down'];
const EXPRESSIONS: readonly Expression[] = ['close_eyes', 'serious', 'eyes_happy', 'mouth_smile_01'];

interface Vertex {
  readonly at: Point;
  readonly surface: Surface;
  readonly u: number;
  readonly v: number;
}

interface Canvas {
  readonly size: number;
  readonly color: Uint8ClampedArray;
  readonly normal: Uint8ClampedArray;
  readonly roughness: Uint8ClampedArray;
  readonly relief: Float32Array;
}

interface Island {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

const LAYOUT = {
  front: { scale: 2.07, x: 0.002, y: 0.004 },
  throat: { scale: 0.9, x: -0.62, y: 0.732 },
  mouth: { scale: 1, x: 0.23, y: 0.1 },
  left: { scale: 1.45, x: 0.27, y: -0.38 },
  right: { scale: 1.45, x: 0.44, y: -0.12 },
} as const;

function required<T>(item: T | undefined | null): T {
  if (item === undefined || item === null) throw new Error('Missing source attribute in the universal male head');
  return item;
}

function skinLayout(points: readonly Vertex[], indices: readonly number[]): Island[] {
  const sets: number[] = points.map((_p: Vertex, i: number): number => i);
  const find = (i: number): number => {
    let root: number = i;
    while (sets[root] !== root) root = required(sets[root]);
    sets[i] = root;
    return root;
  };
  for (let i: number = 0; i < indices.length; i += 3) {
    const start: number = find(required(indices[i]));
    sets[find(required(indices[i + 1]))] = start;
    sets[find(required(indices[i + 2]))] = start;
  }
  const regions: Map<number, Island> = new Map();
  for (const [i, vertex] of points.entries()) {
    if (vertex.at[2] > 100) regions.set(find(i), LAYOUT.front);
    if (vertex.at[2] < -60 && vertex.at[1] > 1660 && Math.abs(vertex.at[0]) > 10) regions.set(find(i), vertex.at[0] > 0 ? LAYOUT.left : LAYOUT.right);
    if (vertex.v > 0.65) regions.set(find(i), LAYOUT.mouth);
    if (vertex.u > 0.7) regions.set(find(i), LAYOUT.throat);
  }
  return points.map((_v: Vertex, i: number): Island => required(regions.get(find(i))));
}

function scaled([x, y, z]: Point, factor: number): Point {
  return [x * factor, y * factor, z * factor];
}

function delta(a: Point, b: Point): Point {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function vectorAttribute(doc: Document, points: readonly Point[]): Accessor {
  return doc.createAccessor().setType('VEC3').setBuffer(required(doc.getRoot().listBuffers()[0])).setArray(Float32Array.from(points.flat()));
}

function positions(at: readonly Point[]): Point[] {
  return at.map((p: Point): Point => scaled(p, 1 / ART.mm));
}

function sculptPart(doc: Document, mesh: Mesh, part: Primitive, points: readonly Vertex[], indices: readonly number[]): void {
  const pos: Accessor = required(part.getAttribute('POSITION'));
  const norm: Accessor = required(part.getAttribute('NORMAL'));
  const eyes: boolean = mesh.getName() === 'Eyes';
  const rest: Point[] = points.map((v: Vertex): Point => restPoint(v.at, v.surface));
  const normalsOf = (at: readonly Point[]): readonly Point[] => weldedNormals(positions(at), indices);
  const source: readonly Point[] = normalsOf(points.map((v: Vertex): Point => v.at));
  const authored: Point[] = rest.map((_p: Point, i: number): Point => pointAt(norm, i));
  const normals = (at: readonly Point[]): Point[] => normalsOf(at).map((n: Point, i: number): Point => {
    const [a, b, c] = delta(required(authored[i]), required(source[i]));
    return unit([n[0] + a, n[1] + b, n[2] + c]);
  });
  const base: Point[] = normals(rest);
  for (const [i, at] of positions(rest).entries()) {
    pos.setElement(i, [...at]);
    norm.setElement(i, [...required(base[i])]);
  }
  const names: readonly (Expression | EyeMove)[] = eyes ? LOOKS : mesh.getName() === 'Eyebrows' ? EXPRESSIONS.slice(0, 3) : EXPRESSIONS;
  mesh.setExtras({ ...mesh.getExtras(), targetNames: [...names] }).setWeights(names.map((): number => 0));
  for (const name of names) {
    const pose: Point[] = rest.map((at: Point, i: number): Point => {
      if (name === 'eyes_look_left' || name === 'eyes_look_right' || name === 'eyes_look_up' || name === 'eyes_look_down') return gaze(at, name);
      return expression(at, required(points[i]).surface, name);
    });
    const movement: Point[] = positions(pose.map((p: Point, i: number): Point => delta(p, required(rest[i]))));
    const bend: Point[] = normals(pose).map((n: Point, i: number): Point => delta(n, required(base[i])));
    part.addTarget(doc.createPrimitiveTarget(name).setAttribute('POSITION', vectorAttribute(doc, movement)).setAttribute('NORMAL', vectorAttribute(doc, bend)));
  }
}

function write(canvas: Canvas, pixel: number, ink: Finish): void {
  canvas.color.set(ink.color, pixel * 3);
  canvas.roughness[pixel * 3 + 1] = 255 * ink.roughness;
  canvas.relief[pixel] = ink.height;
}

function pad(canvas: Canvas): void {
  const { size, roughness, normal, color, relief } = canvas;
  for (let pass: number = 0; pass < ART.bleed; pass += 1) {
    const previous: Uint8ClampedArray = roughness.slice();
    for (let i: number = 0; i < size * size; i += 1) {
      const g: number = i * 3 + 1;
      if (previous[g] !== 0) continue;
      const from: number = i % size !== 0 && (previous[g - 3] ?? 0) > 0 ? i - 1
        : i % size !== size - 1 && (previous[g + 3] ?? 0) > 0 ? i + 1
          : (previous[g - size * 3] ?? 0) > 0 ? i - size : i + size;
      if ((previous[from * 3 + 1] ?? 0) === 0) continue;
      for (const map of [color, normal, roughness]) map.copyWithin(i * 3, from * 3, from * 3 + 3);
      relief[i] = relief[from] ?? 0;
    }
  }
}

function bump({ size, normal, relief }: Canvas): void {
  for (let i: number = 0; i < size * size; i += 1) {
    const at: number = 3 * i;
    if (normal[at + 2] === 0) {
      normal.set([128, 128, 255], at);
      continue;
    }
    const slope = (step: number): number => (relief[i - step] ?? 0) - (relief[i + step] ?? 0);
    const x: number = ((normal[at] ?? 128) - 127.5) / 127.5;
    const y: number = ((normal[at + 1] ?? 128) - 127.5) / 127.5;
    const z: number = ((normal[at + 2] ?? 255) - 127.5) / 127.5;
    const n: Point = unit([x * ART.normalStrength + slope(1), y * ART.normalStrength - slope(size), z]);
    normal.set(n.map((v: number): number => (1 + v) * 127.5), at);
  }
}

async function original(source: string, name: string): Promise<Uint8Array> {
  const { data, info } = await sharp(join(source, name)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== ART.size || info.height !== ART.size || info.channels !== 3) throw new Error(`Expected 2048 x 2048 master for ${name}`);
  return data;
}

function sample(image: Uint8Array, u: number, v: number): Point {
  const x: number = Math.max(0, Math.min(ART.size - 2, u * ART.size - 0.5));
  const y: number = Math.max(0, Math.min(ART.size - 2, v * ART.size - 0.5));
  const base: number = (Math.floor(y) * ART.size + Math.floor(x)) * 3;
  const row: number = ART.size * 3;
  const fx: number = x % 1;
  const fy: number = y % 1;
  const read = (at: number): number => (image[at] ?? 0) * (1 - fx) + (image[at + 3] ?? 0) * fx;
  const channel = (offset: number): number => read(base + offset) * (1 - fy) + read(base + row + offset) * fy;
  return [channel(0), channel(1), channel(2)];
}

async function portrait(canvas: Canvas, uv: Accessor, points: readonly Vertex[], indices: readonly number[], source: string): Promise<void> {
  const [color, normal] = await Promise.all([original(source, ART.skin), original(source, ART.normal)]);
  const layout: Island[] = skinLayout(points, indices);
  const mapped: Vertex[] = points.map((p: Vertex, i: number): Vertex => {
    const { x, y, scale }: Island = required(layout[i]);
    const u: number = p.u * scale + x;
    const v: number = p.v * scale + y;
    uv.setElement(i, [u, v]);
    return { ...p, u: u * canvas.size - 0.5, v: v * canvas.size - 0.5 };
  });
  for (let i: number = 0; i < indices.length; i += 3) {
    const index: number = required(indices[i]);
    const a: Vertex = required(mapped[index]);
    const b: Vertex = required(mapped[required(indices[i + 1])]);
    const c: Vertex = required(mapped[required(indices[i + 2])]);
    const { x, y, scale }: Island = required(layout[index]);
    const area: number = (b.u - a.u) * (c.v - a.v) - (b.v - a.v) * (c.u - a.u);
    if (Math.abs(area) < 1e-9) continue;
    for (let row: number = Math.ceil(Math.min(a.v, b.v, c.v)); row <= Math.max(a.v, b.v, c.v); row += 1) {
      for (let col: number = Math.ceil(Math.min(a.u, b.u, c.u)); col <= Math.max(a.u, b.u, c.u); col += 1) {
        const second: number = ((col - a.u) * (c.v - a.v) - (row - a.v) * (c.u - a.u)) / area;
        const third: number = ((b.u - a.u) * (row - a.v) - (b.v - a.v) * (col - a.u)) / area;
        const first: number = 1 - second - third;
        if (Math.min(first, second, third) < -1e-6) continue;
        const at: number = row * canvas.size + col;
        const blend = (axis: 0 | 1 | 2): number => a.at[axis] * first + b.at[axis] * second + c.at[axis] * third;
        const u: number = ((col + 0.5) / canvas.size - x) / scale;
        const v: number = ((row + 0.5) / canvas.size - y) / scale;
        write(canvas, at, skinFinish([blend(0), blend(1), blend(2)], sample(color, u, v)));
        canvas.normal.set(sample(normal, u, v), 3 * at);
      }
    }
  }
  pad(canvas);
}

async function encode(texture: Texture, size: number, name: string, pixels: Uint8ClampedArray): Promise<Texture> {
  const data: Buffer = await sharp(Buffer.from(pixels), { raw: { width: size, height: size, channels: 3 } }).webp({ lossless: true, effort: 4 }).toBuffer();
  return texture.setName(name).setMimeType('image/webp').setURI(`${name}.webp`).setImage(data);
}

async function build(doc: Document, mesh: Mesh, source: string): Promise<void> {
  const part: Primitive = required(mesh.listPrimitives()[0]);
  const position: Accessor = required(part.getAttribute('POSITION'));
  const uv: Accessor = required(part.getAttribute('TEXCOORD_0'));
  const material: Material = required(part.getMaterial());
  const eyes: boolean = mesh.getName() === 'Eyes';
  const head: boolean = mesh.getName() === 'Head';
  if (!eyes && !head && mesh.getName() !== 'Eyebrows') throw new Error('Unexpected source mesh');
  if (part.listTargets().length > 0) throw new Error('Use the head before the expression pass');
  if (mesh.getName() === 'Eyebrows') shapeBrows(part);
  const points: Vertex[] = Array.from({ length: position.getCount() }, (_: unknown, i: number): Vertex => {
    const [u = 0, v = 0]: number[] = uv.getElement(i, []);
    const at: Point = scaled(pointAt(position, i), ART.mm);
    const surface: Surface = head ? 'skin' : eyes ? 'eye' : v >= ART.lashesFrom ? 'lash' : 'brow';
    if (surface === 'eye') uv.setElement(i, irisUV(at));
    if (surface === 'lash') uv.setElement(i, [u, 0.85 + (v - ART.lashesFrom) * 0.7]);
    return { at, surface, u, v };
  });
  const indices: readonly number[] = faceIndices(part);
  sculptPart(doc, mesh, part, points, indices);
  const size: number = head ? ART.size : ART.details;
  const map = (): Uint8ClampedArray => new Uint8ClampedArray(size * size * 3);
  const canvas: Canvas = { size, color: map(), normal: map(), roughness: map(), relief: new Float32Array(size * size) };
  const base: Texture = material.getBaseColorTexture() ?? doc.createTexture();
  const detail: Texture = material.getNormalTexture() ?? doc.createTexture();
  const packed: Texture = material.getMetallicRoughnessTexture() ?? doc.createTexture();
  if (head) await portrait(canvas, uv, points, indices, source);
  else {
    const finish = eyes ? eyeFinish : browFinish;
    for (let i: number = 0; i < size * size; i += 1) {
      const u: number = (i % size + 0.5) / size;
      const v: number = (Math.floor(i / size) + 0.5) / size;
      write(canvas, i, finish(u, v));
      canvas.normal.set([128, 128, 255], 3 * i);
    }
  }
  bump(canvas);
  const name: string = mesh.getName();
  material.setExtras({ ...material.getExtras(), heroSurface: true });
  material.setBaseColorTexture(await encode(base, size, `${name}_color`, canvas.color));
  material.setNormalTexture(await encode(detail, size, `${name}_normal`, canvas.normal));
  material.setMetallicRoughnessTexture(await encode(packed, size, `${name}_roughness`, canvas.roughness));
  material.setMetallicFactor(0).setRoughnessFactor(1);
}

async function main(): Promise<void> {
  const [base, textures, target = ART.model] = process.argv.slice(2);
  if (base === undefined || textures === undefined) throw new Error('Pass the source GLB and Quaternius texture folder');
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const io: NodeIO = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const doc: Document = await io.read(base);
  await Promise.all(doc.getRoot().listMeshes().map((mesh: Mesh): Promise<void> => build(doc, mesh, textures)));
  doc.createExtension(EXTTextureWebP).setRequired(true);
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(target, doc);
}

if (import.meta.main) await main();
