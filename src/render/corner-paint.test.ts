import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BufferGeometry } from 'three';
import { BufferAttribute, Color, DataTexture, Matrix4, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, SRGBColorSpace, Vector4 } from 'three';
import { drained } from '../../sim/work.ts';
import { must } from '../../test/support.ts';
import type { ArmourTrim } from './armour-finish.ts';
import { armourSeam } from './armour-finish.ts';
import type { CornerLook, CornerPiece } from './corner-paint.ts';
import { CORNER_PAINT, cornerLookOf, cornerWork, noteCorners, picturesReady, toneByte } from './corner-paint.ts';
import { PICTURES } from './corner-picture.ts';

const FULL: number = 255;
const BARE: CornerLook = { trim: null, skin: false, eye: false, worn: false };

function skinned(geometry: BufferGeometry): BufferGeometry {
  const count: number = must(geometry.attributes['position'], 'position').count;
  geometry.setAttribute('skinIndex', new BufferAttribute(Uint16Array.from({ length: count * 4 }, (_none: unknown, at: number): number => at % 4), 4));
  geometry.setAttribute('skinWeight', new BufferAttribute(new Float32Array(count * 4).fill(0.25), 4));
  return geometry;
}

function piece(material: MeshStandardMaterial, look: CornerLook = BARE, geometry: BufferGeometry = skinned(new PlaneGeometry(2, 2, 2, 2))): CornerPiece {
  return { geometry, material, look, ranges: null, placed: null };
}

function made(...pieces: readonly CornerPiece[]): BufferGeometry {
  return drained(cornerWork(pieces, PICTURES));
}

function corner(shape: BufferGeometry, name: string, at: number): number[] {
  const attribute = must(shape.attributes[name], name);
  return Array.from({ length: attribute.itemSize }, (_none: unknown, slot: number): number => attribute.array[at * attribute.itemSize + slot] ?? Number.NaN);
}

function picture(pixel: readonly [number, number, number], coloured: boolean = false): DataTexture {
  const texture: DataTexture = new DataTexture(Uint8Array.from([...pixel, FULL]), 1, 1);
  if (coloured) texture.colorSpace = SRGBColorSpace;
  return texture;
}

function trimmed(over: Partial<ArmourTrim> = {}): ArmourTrim {
  return { panel: new Vector4(-1, 2, 0, 0.5), craft: new Vector4(0, 0, 0.52, 0.28), edging: new Color(0.25, 0.5, 1), stone: new Color(0, 0, 0), royal: false, fine: false, plain: '0.0', ...over };
}

void test('pieces become one shape that keeps every place, joint and triangle', (): void => {
  const one: CornerPiece = piece(new MeshStandardMaterial());
  const two: CornerPiece = piece(new MeshStandardMaterial(), BARE, skinned(new PlaneGeometry(4, 4, 1, 1)));
  const shape: BufferGeometry = made(one, two);
  assert.equal(must(shape.attributes['position'], 'position').count, 9 + 4);
  assert.equal(must(shape.index, 'index').count, (8 + 2) * 3);
  const index: ArrayLike<number> = must(shape.index, 'index').array;
  const from: ArrayLike<number> = must(one.geometry.index, 'index').array;
  for (let at: number = 0; at < from.length; at += 1) {
    const source: number = from[at] ?? 0;
    const to: number = index[at] ?? 0;
    assert.deepEqual(corner(shape, 'position', to), corner(one.geometry, 'position', source));
    assert.deepEqual(corner(shape, 'skinIndex', to), corner(one.geometry, 'skinIndex', source));
    assert.deepEqual(corner(shape, 'skinWeight', to), corner(one.geometry, 'skinWeight', source));
  }
  shape.computeBoundingSphere();
  assert.ok((shape.boundingSphere?.radius ?? 0) > 2);
});

void test('only the corners that are drawn are kept', (): void => {
  const whole: CornerPiece = piece(new MeshStandardMaterial());
  const shape: BufferGeometry = made({ ...whole, ranges: [{ start: 0, count: 6 }] });
  assert.equal(must(shape.index, 'index').count, 6);
  assert.equal(must(shape.attributes['position'], 'position').count, 4);
});

void test('a corner takes its colour from the material, its picture and the colours stored on the model', (): void => {
  const plain: MeshStandardMaterial = new MeshStandardMaterial({ color: new Color(0.25, 1, 0.5) });
  assert.deepEqual(corner(made(piece(plain)), 'tone', 0), [toneByte(0.25), FULL, toneByte(0.5), 0]);
  const map: DataTexture = picture([128, FULL, 0], true);
  const pictured: MeshStandardMaterial = new MeshStandardMaterial({ map });
  assert.deepEqual(corner(made(piece(pictured)), 'tone', 0), [toneByte(new Color().setRGB(128 / FULL, 1, 0, SRGBColorSpace).r), FULL, 0, 0]);
  const geometry: BufferGeometry = skinned(new PlaneGeometry(2, 2, 1, 1));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(12).fill(0.5), 3));
  assert.deepEqual(corner(made(piece(new MeshStandardMaterial({ vertexColors: true }), BARE, geometry)), 'tone', 0), [toneByte(0.5), toneByte(0.5), toneByte(0.5), 0]);
  assert.deepEqual(corner(made(piece(new MeshStandardMaterial(), BARE, geometry)), 'tone', 0), [FULL, FULL, FULL, 0]);
});

void test('roughness, metal and shelter come from their own pictures', (): void => {
  const material: MeshStandardMaterial = new MeshStandardMaterial({ roughness: 1, metalness: 1, roughnessMap: picture([0, 51, 0]), metalnessMap: picture([0, 0, 102]), aoMap: picture([153, 0, 0]) });
  const shape: BufferGeometry = made(piece(material));
  assert.deepEqual(corner(shape, 'finish', 0), [51, 102, 0, 0]);
  assert.deepEqual(corner(shape, 'edging', 0), [0, 0, 0, 153]);
  assert.deepEqual(corner(made(piece(new MeshStandardMaterial({ roughness: 0.6, metalness: 0.2 }))), 'finish', 0), [153, 51, 0, 0]);
});

void test('a finished piece carries where its trim runs, in its own measure, and a piece without a finish has none', (): void => {
  const trim: ArmourTrim = trimmed();
  const shape: BufferGeometry = made(piece(new MeshStandardMaterial({ roughness: 1, color: new Color(0.25, 0.25, 0.25) }), { ...BARE, trim }));
  for (let at: number = 0; at < 9; at += 1) {
    const [x, y] = corner(shape, 'position', at);
    assert.ok(Math.abs(must(corner(shape, 'seam', at)[0], 'seam') - armourSeam(trim, must(x, 'x'), must(y, 'y'))) < 1e-6);
    assert.deepEqual(corner(shape, 'edging', at), [toneByte(0.25), toneByte(0.5), FULL, FULL]);
    assert.deepEqual(corner(shape, 'finish', at).slice(1), [Math.round(0.28 * FULL), FULL, 0]);
  }
  assert.ok(must(corner(shape, 'tone', 0)[0], 'tone') > toneByte(0.25));
  assert.ok(must(corner(shape, 'finish', 0)[0], 'roughness') < FULL);
  assert.equal(corner(made(piece(new MeshStandardMaterial())), 'seam', 0)[0], CORNER_PAINT.noSeam);
  assert.equal(corner(made(piece(new MeshStandardMaterial(), { ...BARE, trim: trimmed({ plain: '1.0' }) })), 'seam', 0)[0], CORNER_PAINT.noSeam);
});

void test('skin, glowing eyes and what is worn are told apart from the rest of a body', (): void => {
  const shape: BufferGeometry = made(piece(new MeshStandardMaterial(), { ...BARE, skin: true }), piece(new MeshStandardMaterial(), { ...BARE, eye: true }), piece(new MeshStandardMaterial(), { ...BARE, skin: true, worn: true }));
  assert.equal(corner(shape, 'finish', 0)[3], FULL);
  assert.equal(corner(shape, 'tone', 0)[3], 0);
  assert.equal(corner(shape, 'finish', 9)[3], 0);
  assert.equal(corner(shape, 'tone', 9)[3], FULL);
  assert.equal(corner(shape, 'finish', 18)[3], FULL);
  assert.equal(corner(shape, 'tone', 18)[3], CORNER_PAINT.worn);
});

void test('a piece bound elsewhere is moved to where the body is bound', (): void => {
  const moved: BufferGeometry = made({ ...piece(new MeshStandardMaterial()), placed: new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 5, 0) });
  const [x, y, z] = corner(moved, 'position', 0);
  assert.deepEqual([x, y, z].map((value: number | undefined): number => Math.round((value ?? 0) * 1e4) / 1e4), [-1, 5, 1]);
  assert.deepEqual(corner(moved, 'normal', 0).map((value: number): number => Math.abs(value)), [0, 127, 0, 0]);
});

void test('the work is cut into slices and ends in the same shape', (): void => {
  const big: BufferGeometry = skinned(new PlaneGeometry(1, 1, 100, 100));
  const work = cornerWork([piece(new MeshStandardMaterial(), BARE, big)], PICTURES);
  let slices: number = 0;
  for (let step = work.next(); step.done !== true; step = work.next()) slices += 1;
  assert.ok(slices >= Math.floor((101 * 101) / CORNER_PAINT.slice));
});

void test('a shape with more corners than two bytes can count keeps its triangles', (): void => {
  const big: BufferGeometry = skinned(new PlaneGeometry(1, 1, 300, 300));
  const shape: BufferGeometry = made(piece(new MeshStandardMaterial(), BARE, big));
  assert.deepEqual([...must(shape.index, 'index').array].length, 300 * 300 * 6);
  assert.ok(Math.max(...Array.from(must(shape.index, 'index').array).slice(-6)) > 0xffff);
});

void test('a picture that repeats is averaged over as many squares as a corner covers', (): void => {
  const bytes: Uint8Array = Uint8Array.from([0, 0, 0, FULL, FULL, FULL, FULL, FULL, FULL, FULL, FULL, FULL, 0, 0, 0, FULL]);
  const map: DataTexture = new DataTexture(bytes, 2, 2);
  map.wrapS = RepeatWrapping;
  map.wrapT = RepeatWrapping;
  map.repeat.set(8, 8);
  assert.deepEqual(corner(made(piece(new MeshStandardMaterial({ map }))), 'tone', 4), [toneByte(0.5), toneByte(0.5), toneByte(0.5), 0]);
});

void test('a material remembers how it joins, and pieces wait for their pictures', (): void => {
  const material: MeshStandardMaterial = new MeshStandardMaterial();
  assert.equal(cornerLookOf(material), null);
  noteCorners(material, BARE);
  assert.equal(cornerLookOf(material), BARE);
  assert.equal(picturesReady([{ material }], PICTURES), true);
  assert.equal(picturesReady([{ material: new MeshStandardMaterial({ map: new DataTexture(null, 0, 0) }) }], PICTURES), false);
});
