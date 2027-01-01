import type { BufferGeometry, Material, Matrix4, MeshStandardMaterial, Texture } from 'three';
import { BufferAttribute, BufferGeometry as Geometry, InterleavedBufferAttribute, Matrix3, Vector3 } from 'three';
import type { Work } from '../../sim/work.ts';
import type { ArmourTrim } from './armour-finish.ts';
import { armourSeam, CRAFT } from './armour-finish.ts';
import type { CornerPicture, PictureReader, Tint } from './corner-picture.ts';
import { pictureAt } from './corner-picture.ts';
import type { CasterRange } from './shadow-caster.ts';
import type { Vertices } from './vertex-layout.ts';

export const CORNER_PAINT = {
  noSeam: 9,
  slice: 2048,
  joints: 4,
  byte: 255,
  signed: 127,
  corners: 3,
  worn: 128,
} as const;

export interface CornerLook {
  readonly trim: ArmourTrim | null;
  readonly skin: boolean;
  readonly eye: boolean;
  readonly worn: boolean;
}

export interface CornerPiece {
  readonly geometry: BufferGeometry;
  readonly material: MeshStandardMaterial;
  readonly look: CornerLook;
  readonly ranges: readonly CasterRange[] | null;
  readonly placed: Matrix4 | null;
}

const looks: WeakMap<Material, CornerLook> = new WeakMap<Material, CornerLook>();

export function noteCorners(material: Material, look: CornerLook): void {
  looks.set(material, look);
}

export function cornerLookOf(material: Material): CornerLook | null {
  return looks.get(material) ?? null;
}

interface Values {
  readonly array: ArrayLike<number>;
  readonly stride: number;
  readonly offset: number;
}

interface Reading {
  readonly picture: CornerPicture;
  readonly uv: Values;
  readonly turn: readonly number[];
  readonly stretch: number;
}

interface Taken {
  readonly piece: CornerPiece;
  readonly from: Uint32Array;
  readonly index: Uint32Array;
  readonly start: number;
}

interface Sheet {
  readonly position: Float32Array;
  readonly normal: Int8Array;
  readonly joints: Uint16Array;
  readonly weights: Float32Array;
  readonly tone: Uint8Array;
  readonly finish: Uint8Array;
  readonly edging: Uint8Array;
  readonly seam: Float32Array;
}

type Stroke = (from: number, to: number) => void;

function mapsOf({ map, roughnessMap, metalnessMap, aoMap }: MeshStandardMaterial): Texture[] {
  return [map, roughnessMap, metalnessMap, aoMap].filter((texture: Texture | null): texture is Texture => texture !== null);
}

function valuesOf(attribute: Vertices): Values {
  if (!attribute.normalized) return attribute instanceof InterleavedBufferAttribute ? { array: attribute.data.array, stride: attribute.data.stride, offset: attribute.offset } : { array: attribute.array, stride: attribute.itemSize, offset: 0 };
  const { count, itemSize }: Vertices = attribute;
  const array: Float32Array = new Float32Array(count * itemSize);
  for (let at: number = 0; at < count; at += 1) for (let part: number = 0; part < itemSize; part += 1) array[at * itemSize + part] = attribute.getComponent(at, part);
  return { array, stride: itemSize, offset: 0 };
}

function named(geometry: BufferGeometry, name: string): Values | null {
  const attribute: Vertices | undefined = geometry.attributes[name];
  return attribute === undefined ? null : valuesOf(attribute);
}

function readingOf(texture: Texture | null, geometry: BufferGeometry, pictures: PictureReader): Reading | null {
  if (texture === null) return null;
  const uv: Values | null = named(geometry, texture.channel === 0 ? 'uv' : `uv${texture.channel}`);
  const picture: CornerPicture | null = uv === null ? null : pictures.read(texture);
  if (uv === null || picture === null) return null;
  if (texture.matrixAutoUpdate) texture.updateMatrix();
  const turn: readonly number[] = texture.matrix.elements;
  return { picture, uv, turn, stretch: Math.hypot(turn[0] ?? 1, turn[1] ?? 0) };
}

function sampled({ picture, uv, turn, stretch }: Reading, corner: number, wide: number, out: Tint): Tint {
  const at: number = corner * uv.stride + uv.offset;
  const u: number = uv.array[at] ?? 0;
  const v: number = uv.array[at + 1] ?? 0;
  return pictureAt(picture, (turn[0] ?? 1) * u + (turn[3] ?? 0) * v + (turn[6] ?? 0), (turn[1] ?? 0) * u + (turn[4] ?? 1) * v + (turn[7] ?? 0), wide * stretch, out);
}

function byteOf(value: number): number {
  return Math.round(Math.min(1, Math.max(0, value)) * CORNER_PAINT.byte);
}

export function toneByte(light: number): number {
  return byteOf(Math.sqrt(Math.max(0, light)));
}

function takenFrom(piece: CornerPiece, start: number): Taken {
  const { geometry, ranges }: CornerPiece = piece;
  const corners: number = geometry.attributes['position']?.count ?? 0;
  const source: ArrayLike<number> | null = geometry.index?.array ?? null;
  const length: number = source?.length ?? corners;
  const spans: readonly { readonly start: number; readonly end: number }[] = (ranges ?? [{ start: 0, count: length }]).map((range: CasterRange): { readonly start: number; readonly end: number } => ({ start: Math.max(0, range.start), end: Math.min(length, range.start + range.count) }));
  const known: Uint32Array = new Uint32Array(corners);
  const from: Uint32Array = new Uint32Array(corners);
  const index: Uint32Array = new Uint32Array(spans.reduce((sum: number, span: { readonly start: number; readonly end: number }): number => sum + Math.max(0, span.end - span.start), 0));
  let kept: number = 0;
  let filled: number = 0;
  for (const span of spans) {
    for (let at: number = span.start; at < span.end; at += 1) {
      const corner: number = source === null ? at : (source[at] ?? 0);
      let place: number = known[corner] ?? 0;
      if (place === 0) {
        from[kept] = corner;
        kept += 1;
        place = kept;
        known[corner] = place;
      }
      index[filled] = start + place - 1;
      filled += 1;
    }
  }
  return { piece, from: from.slice(0, kept), index, start };
}

function widths({ array, stride, offset }: Values, { from, index, start }: Taken): Float32Array {
  const total: Float32Array = new Float32Array(from.length);
  const count: Uint16Array = new Uint16Array(from.length);
  const between = (a: number, b: number): number => {
    const across: number = (array[a] ?? 0) - (array[b] ?? 0);
    const along: number = (array[a + 1] ?? 0) - (array[b + 1] ?? 0);
    return Math.sqrt(across * across + along * along);
  };
  const add = (to: number, wide: number): void => {
    total[to] = (total[to] ?? 0) + wide;
    count[to] = (count[to] ?? 0) + 2;
  };
  for (let at: number = 0; at + 2 < index.length; at += CORNER_PAINT.corners) {
    const one: number = (index[at] ?? 0) - start;
    const two: number = (index[at + 1] ?? 0) - start;
    const three: number = (index[at + 2] ?? 0) - start;
    const a: number = (from[one] ?? 0) * stride + offset;
    const b: number = (from[two] ?? 0) * stride + offset;
    const c: number = (from[three] ?? 0) * stride + offset;
    const ab: number = between(a, b);
    const bc: number = between(b, c);
    const ca: number = between(c, a);
    add(one, ab + ca);
    add(two, ab + bc);
    add(three, bc + ca);
  }
  for (let at: number = 0; at < total.length; at += 1) total[at] = (total[at] ?? 0) / Math.max(1, count[at] ?? 1);
  return total;
}

function placing(sheet: Sheet, { piece, from, start }: Taken): Stroke {
  const { geometry, placed }: CornerPiece = piece;
  const position: Values | null = named(geometry, 'position');
  const normal: Values | null = named(geometry, 'normal');
  const turn: Matrix3 | null = placed === null ? null : new Matrix3().getNormalMatrix(placed);
  const point: Vector3 = new Vector3();
  const read = ({ array, stride, offset }: Values, corner: number): Vector3 => {
    const at: number = corner * stride + offset;
    return point.set(array[at] ?? 0, array[at + 1] ?? 0, array[at + 2] ?? 0);
  };
  return (first: number, last: number): void => {
    if (position === null) return;
    for (let at: number = first; at < last; at += 1) {
      const corner: number = from[at] ?? 0;
      const to: number = (start + at) * 3;
      read(position, corner);
      if (placed !== null) point.applyMatrix4(placed);
      sheet.position[to] = point.x;
      sheet.position[to + 1] = point.y;
      sheet.position[to + 2] = point.z;
      if (normal === null) continue;
      read(normal, corner);
      if (turn !== null) point.applyMatrix3(turn);
      point.normalize();
      sheet.normal[(start + at) * 4] = Math.round(point.x * CORNER_PAINT.signed);
      sheet.normal[(start + at) * 4 + 1] = Math.round(point.y * CORNER_PAINT.signed);
      sheet.normal[(start + at) * 4 + 2] = Math.round(point.z * CORNER_PAINT.signed);
    }
  };
}

function jointing(sheet: Sheet, { piece, from, start }: Taken): Stroke {
  const joints: Values | null = named(piece.geometry, 'skinIndex');
  const weights: Values | null = named(piece.geometry, 'skinWeight');
  return (first: number, last: number): void => {
    if (joints === null || weights === null || sheet.joints.length === 0) return;
    for (let at: number = first; at < last; at += 1) {
      const joint: number = (from[at] ?? 0) * joints.stride + joints.offset;
      const weight: number = (from[at] ?? 0) * weights.stride + weights.offset;
      const to: number = (start + at) * CORNER_PAINT.joints;
      for (let slot: number = 0; slot < CORNER_PAINT.joints; slot += 1) {
        sheet.joints[to + slot] = joints.array[joint + slot] ?? 0;
        sheet.weights[to + slot] = weights.array[weight + slot] ?? 0;
      }
    }
  };
}

function toning(sheet: Sheet, { piece, from, start }: Taken, map: Reading | null, wide: Float32Array | null): Stroke {
  const { geometry, material, look }: CornerPiece = piece;
  const { r, g, b }: { readonly r: number; readonly g: number; readonly b: number } = material.color;
  const stored: Values | null = material.vertexColors ? named(geometry, 'color') : null;
  const bright: number = look.trim === null ? 1 : CRAFT.brightness;
  const unworn: number = look.eye ? CORNER_PAINT.byte : 0;
  const kind: number = look.worn ? CORNER_PAINT.worn : unworn;
  const colour: Tint = [1, 1, 1];
  return (first: number, last: number): void => {
    for (let at: number = first; at < last; at += 1) {
      const corner: number = from[at] ?? 0;
      const to: number = (start + at) * 4;
      if (map !== null) sampled(map, corner, wide?.[at] ?? 0, colour);
      const own: number = stored === null ? 0 : corner * stored.stride + stored.offset;
      sheet.tone[to] = toneByte(r * colour[0] * (stored?.array[own] ?? 1) * bright);
      sheet.tone[to + 1] = toneByte(g * colour[1] * (stored?.array[own + 1] ?? 1) * bright);
      sheet.tone[to + 2] = toneByte(b * colour[2] * (stored?.array[own + 2] ?? 1) * bright);
      sheet.tone[to + 3] = kind;
    }
  };
}

interface Surface {
  readonly roughness: Reading | null;
  readonly metalness: Reading | null;
  readonly shelter: Reading | null;
}

function finishing(sheet: Sheet, { piece, from, start }: Taken, { roughness, metalness, shelter }: Surface, wide: Float32Array | null): Stroke {
  const { geometry, material, look }: CornerPiece = piece;
  const { trim }: CornerLook = look;
  const position: Values | null = named(geometry, 'position');
  const plain: Values | null = trim?.plain === 'plainPanel' ? named(geometry, 'plainPanel') : null;
  const always: number = trim === null || trim.plain === '1.0' ? 1 : 0;
  const smooth: number = trim === null ? 1 : CRAFT.smoothness;
  const metal: number = trim === null ? 0 : trim.craft.w;
  const edge: Tint = trim === null ? [0, 0, 0] : [toneByte(trim.edging.r), toneByte(trim.edging.g), toneByte(trim.edging.b)];
  const skin: number = look.skin ? CORNER_PAINT.byte : 0;
  const read: Tint = [1, 1, 1];
  return (first: number, last: number): void => {
    for (let at: number = first; at < last; at += 1) {
      const corner: number = from[at] ?? 0;
      const to: number = (start + at) * 4;
      const spread: number = wide?.[at] ?? 0;
      const rough: number = roughness === null ? 1 : sampled(roughness, corner, spread, read)[1];
      const shine: number = metalness === null ? 1 : sampled(metalness, corner, spread, read)[2];
      const open: number = shelter === null ? 1 : (sampled(shelter, corner, spread, read)[0] - 1) * material.aoMapIntensity + 1;
      const motif: number = 1 - (plain === null ? always : (plain.array[corner * plain.stride + plain.offset] ?? 0));
      sheet.finish[to] = byteOf(material.roughness * rough * smooth);
      sheet.finish[to + 1] = byteOf(Math.max(material.metalness * shine, metal));
      sheet.finish[to + 2] = byteOf(motif);
      sheet.finish[to + 3] = skin;
      sheet.edging[to] = edge[0];
      sheet.edging[to + 1] = edge[1];
      sheet.edging[to + 2] = edge[2];
      sheet.edging[to + 3] = byteOf(open);
      const place: number = position === null ? 0 : corner * position.stride + position.offset;
      sheet.seam[start + at] = trim === null || motif <= 0 ? CORNER_PAINT.noSeam : armourSeam(trim, position?.array[place] ?? 0, position?.array[place + 1] ?? 0);
    }
  };
}

function strokesOf(sheet: Sheet, own: Taken, pictures: PictureReader): readonly Stroke[] {
  const { geometry, material }: CornerPiece = own.piece;
  const map: Reading | null = readingOf(material.map, geometry, pictures);
  const surface: Surface = { roughness: readingOf(material.roughnessMap, geometry, pictures), metalness: readingOf(material.metalnessMap, geometry, pictures), shelter: readingOf(material.aoMap, geometry, pictures) };
  const uv: Values | undefined = (map ?? surface.roughness ?? surface.metalness ?? surface.shelter)?.uv;
  const wide: Float32Array | null = uv === undefined ? null : widths(uv, own);
  return [placing(sheet, own), jointing(sheet, own), toning(sheet, own, map, wide), finishing(sheet, own, surface, wide)];
}

function sheetFor(corners: number, skinned: boolean): Sheet {
  const bones: number = skinned ? corners * CORNER_PAINT.joints : 0;
  return {
    position: new Float32Array(corners * 3),
    normal: new Int8Array(corners * 4),
    joints: new Uint16Array(bones),
    weights: new Float32Array(bones),
    tone: new Uint8Array(corners * 4),
    finish: new Uint8Array(corners * 4),
    edging: new Uint8Array(corners * 4),
    seam: new Float32Array(corners),
  };
}

function shapeOf(sheet: Sheet, index: Uint32Array): BufferGeometry {
  const shape: BufferGeometry = new Geometry();
  shape.setAttribute('position', new BufferAttribute(sheet.position, 3));
  shape.setAttribute('normal', new BufferAttribute(sheet.normal, 4, true));
  if (sheet.joints.length > 0) shape.setAttribute('skinIndex', new BufferAttribute(sheet.joints, CORNER_PAINT.joints)).setAttribute('skinWeight', new BufferAttribute(sheet.weights, CORNER_PAINT.joints));
  shape.setAttribute('tone', new BufferAttribute(sheet.tone, 4, true));
  shape.setAttribute('finish', new BufferAttribute(sheet.finish, 4, true));
  shape.setAttribute('edging', new BufferAttribute(sheet.edging, 4, true));
  shape.setAttribute('seam', new BufferAttribute(sheet.seam, 1));
  shape.setIndex(new BufferAttribute(sheet.seam.length > 0xffff ? index : new Uint16Array(index), 1));
  return shape;
}

let empty: BufferGeometry | null = null;

export function emptyCorners(): BufferGeometry {
  empty ??= shapeOf(sheetFor(CORNER_PAINT.corners, true), Uint32Array.from({ length: CORNER_PAINT.corners }, (_none: unknown, at: number): number => at));
  return empty;
}

export function picturesReady(pieces: readonly Pick<CornerPiece, 'material'>[], pictures: PictureReader): boolean {
  return pieces.every(({ material }: Pick<CornerPiece, 'material'>): boolean => mapsOf(material).every((texture: Texture): boolean => pictures.ready(texture)));
}

export function* cornerWork(pieces: readonly CornerPiece[], pictures: PictureReader): Work<BufferGeometry> {
  for (const texture of new Set<Texture>(pieces.flatMap(({ material }: CornerPiece): Texture[] => mapsOf(material)))) {
    if (pictures.holds(texture)) continue;
    pictures.read(texture);
    yield;
  }
  const all: Taken[] = [];
  let corners: number = 0;
  let length: number = 0;
  let spent: number = 0;
  for (const piece of pieces) {
    const own: Taken = takenFrom(piece, corners);
    all.push(own);
    corners += own.from.length;
    length += own.index.length;
    spent += own.from.length;
    if (spent < CORNER_PAINT.slice) continue;
    spent = 0;
    yield;
  }
  const sheet: Sheet = sheetFor(corners, pieces.every(({ geometry }: CornerPiece): boolean => geometry.attributes['skinIndex'] !== undefined));
  const index: Uint32Array = new Uint32Array(length);
  let filled: number = 0;
  for (const own of all) {
    index.set(own.index, filled);
    filled += own.index.length;
    const strokes: readonly Stroke[] = strokesOf(sheet, own, pictures);
    for (let at: number = 0; at < own.from.length; ) {
      const until: number = Math.min(own.from.length, at + CORNER_PAINT.slice - spent);
      for (const stroke of strokes) stroke(at, until);
      spent += until - at;
      at = until;
      if (spent < CORNER_PAINT.slice) continue;
      spent = 0;
      yield;
    }
  }
  return shapeOf(sheet, index);
}
