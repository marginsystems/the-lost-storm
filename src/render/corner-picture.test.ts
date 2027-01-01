import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DataTexture, SRGBColorSpace, Texture } from 'three';
import type { CornerPicture, PictureBytes, PictureReader, Tint } from './corner-picture.ts';
import { CORNER_PICTURE, createPictureShelf, pictureAt, pictureFrom, PICTURES } from './corner-picture.ts';

const FULL: number = CORNER_PICTURE.full;
const CLOSE: number = 1e-5;

function squares(side: number, value: (x: number, y: number) => number): PictureBytes {
  const bytes: Uint8Array = new Uint8Array(side * side * CORNER_PICTURE.stride);
  for (let y: number = 0; y < side; y += 1) for (let x: number = 0; x < side; x += 1) bytes.fill(value(x, y), (y * side + x) * CORNER_PICTURE.stride, (y * side + x) * CORNER_PICTURE.stride + CORNER_PICTURE.stride);
  return { side, bytes };
}

function read(picture: CornerPicture, u: number, v: number, wide: number = 0): number {
  const out: Tint = [0, 0, 0];
  return pictureAt(picture, u, v, wide, out)[0];
}

function near(value: number, wanted: number): void {
  assert.ok(Math.abs(value - wanted) < CLOSE, `${value} is not ${wanted}`);
}

const HALVES: CornerPicture = pictureFrom(squares(4, (x: number): number => (x < 2 ? 0 : FULL)), false, false);
const ROWS: PictureBytes = squares(4, (_x: number, y: number): number => (y < 2 ? 0 : FULL));

void test('a picture is read at the middle of each of its squares and blended between them', (): void => {
  near(read(HALVES, 0.375, 0.5), 0);
  near(read(HALVES, 0.625, 0.5), 1);
  near(read(HALVES, 0.5, 0.5), 0.5);
});

void test('a picture repeats past its edges on every side', (): void => {
  near(read(HALVES, 1.625, -0.5), read(HALVES, 0.625, 0.5));
  near(read(HALVES, 0, 0.5), 0.5);
  near(read(HALVES, 1, 0.5), 0.5);
});

void test('a corner that spreads over the whole picture takes its average', (): void => {
  assert.deepEqual(HALVES.levels.map(({ side }: { readonly side: number }): number => side), [4, 2, 1]);
  near(read(HALVES, 0.1, 0.1, 1), 0.5);
  near(read(HALVES, 0.9, 0.1, 100), 0.5);
});

void test('a coloured picture is averaged as light, not as bytes', (): void => {
  const stripes: PictureBytes = squares(2, (x: number): number => (x === 0 ? 0 : FULL));
  near(read(pictureFrom(stripes, true, false), 0.3, 0.3, 1), 0.5);
  const grey: PictureBytes = squares(2, (): number => 128);
  assert.ok(Math.abs(read(pictureFrom(grey, true, false), 0.3, 0.3) - 0.2159) < 0.001);
  near(read(pictureFrom(grey, false, false), 0.3, 0.3), 128 / FULL);
});

void test('a picture stored upside down is read the right way up', (): void => {
  near(read(pictureFrom(ROWS, false, false), 0.5, 0.375), 0);
  near(read(pictureFrom(ROWS, false, true), 0.5, 0.375), 1);
});

void test('a picture is worked out once, and the one unused for longest goes first', (): void => {
  const asked: unknown[] = [];
  const shelf: PictureReader = createPictureShelf({
    ready: (image: unknown): boolean => image !== null,
    bytes(image: unknown): PictureBytes | null {
      asked.push(image);
      return image === null ? null : squares(1, (): number => FULL);
    },
  }, 2);
  const [first, second, third]: readonly Texture[] = ['first', 'second', 'third'].map((name: string): Texture => {
    const texture: Texture = new Texture();
    texture.source.data = name;
    return texture;
  });
  if (first === undefined || second === undefined || third === undefined) throw new Error('no textures');
  assert.equal(shelf.read(first), shelf.read(first));
  shelf.read(second);
  shelf.read(first);
  shelf.read(third);
  shelf.read(first);
  assert.deepEqual(asked, ['first', 'second', 'third']);
  shelf.read(second);
  assert.deepEqual(asked, ['first', 'second', 'third', 'second']);
});

void test('a picture that has not arrived is not ready and gives nothing', (): void => {
  const empty: Texture = new Texture();
  assert.equal(PICTURES.ready(empty), false);
  assert.equal(PICTURES.read(empty), null);
  const made: DataTexture = new DataTexture(Uint8Array.from([FULL, 0, 0, FULL]), 1, 1);
  made.colorSpace = SRGBColorSpace;
  assert.equal(PICTURES.ready(made), true);
  const picture: CornerPicture | null = PICTURES.read(made);
  assert.ok(picture !== null);
  assert.deepEqual([...pictureAt(picture, 0.2, 0.7, 0, [9, 9, 9])], [1, 0, 0]);
});
