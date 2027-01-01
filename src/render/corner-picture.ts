import type { Texture } from 'three';
import { SRGBColorSpace } from 'three';

export const CORNER_PICTURE = {
  side: 128,
  kept: 16,
  channels: 3,
  stride: 4,
  full: 255,
} as const;

export interface PictureLevel {
  readonly side: number;
  readonly texels: Float32Array;
}

export interface CornerPicture {
  readonly levels: readonly PictureLevel[];
  readonly flipped: boolean;
}

export interface PictureBytes {
  readonly side: number;
  readonly bytes: ArrayLike<number>;
}

export interface PictureReader {
  holds(texture: Texture): boolean;
  ready(texture: Texture): boolean;
  read(texture: Texture): CornerPicture | null;
}

export interface PictureEasel {
  ready(image: unknown): boolean;
  bytes(image: unknown): PictureBytes | null;
}

export type Tint = [number, number, number];

function linearLight(byte: number): number {
  const value: number = byte / CORNER_PICTURE.full;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

const LINEAR: Float32Array = Float32Array.from({ length: CORNER_PICTURE.full + 1 }, (_none: unknown, byte: number): number => linearLight(byte));
const PLAIN: Float32Array = Float32Array.from({ length: CORNER_PICTURE.full + 1 }, (_none: unknown, byte: number): number => byte / CORNER_PICTURE.full);

function firstLevel({ side, bytes }: PictureBytes, colour: boolean): PictureLevel {
  const light: Float32Array = colour ? LINEAR : PLAIN;
  const texels: Float32Array = new Float32Array(side * side * CORNER_PICTURE.channels);
  for (let from: number = 0, to: number = 0; to < texels.length; from += CORNER_PICTURE.stride, to += CORNER_PICTURE.channels) {
    texels[to] = light[bytes[from] ?? 0] ?? 0;
    texels[to + 1] = light[bytes[from + 1] ?? 0] ?? 0;
    texels[to + 2] = light[bytes[from + 2] ?? 0] ?? 0;
  }
  return { side, texels };
}

function halved({ side, texels }: PictureLevel): PictureLevel {
  const half: number = side / 2;
  const next: Float32Array = new Float32Array(half * half * CORNER_PICTURE.channels);
  const row: number = side * CORNER_PICTURE.channels;
  for (let y: number = 0, to: number = 0; y < half; y += 1) {
    for (let x: number = 0, from: number = y * 2 * row; x < half; x += 1, from += CORNER_PICTURE.channels) {
      for (let channel: number = 0; channel < CORNER_PICTURE.channels; channel += 1, from += 1, to += 1) {
        next[to] = ((texels[from] ?? 0) + (texels[from + CORNER_PICTURE.channels] ?? 0) + (texels[from + row] ?? 0) + (texels[from + row + CORNER_PICTURE.channels] ?? 0)) / 4;
      }
    }
  }
  return { side: half, texels: next };
}

export function pictureFrom(bytes: PictureBytes, colour: boolean, flipped: boolean): CornerPicture {
  const levels: PictureLevel[] = [firstLevel(bytes, colour)];
  for (let level: PictureLevel | undefined = levels[0]; level !== undefined && level.side > 1; level = levels.at(-1)) levels.push(halved(level));
  return { levels, flipped };
}

export function pictureAt({ levels, flipped }: CornerPicture, u: number, v: number, wide: number, out: Tint): Tint {
  const finest: number = levels[0]?.side ?? 1;
  const level: PictureLevel | undefined = levels[Math.min(levels.length - 1, Math.max(0, Math.round(Math.log2(Math.max(1, wide * finest)))))];
  if (level === undefined) return out;
  const { side, texels }: PictureLevel = level;
  const x: number = (u - Math.floor(u)) * side - 0.5;
  const down: number = flipped ? 1 - v : v;
  const y: number = (down - Math.floor(down)) * side - 0.5;
  const left: number = Math.floor(x);
  const top: number = Math.floor(y);
  const across: number = x - left;
  const along: number = y - top;
  const west: number = left < 0 ? side - 1 : left;
  const east: number = left + 1 === side ? 0 : left + 1;
  const north: number = (top < 0 ? side - 1 : top) * side;
  const south: number = (top + 1 === side ? 0 : top + 1) * side;
  const northWest: number = (north + west) * CORNER_PICTURE.channels;
  const northEast: number = (north + east) * CORNER_PICTURE.channels;
  const southWest: number = (south + west) * CORNER_PICTURE.channels;
  const southEast: number = (south + east) * CORNER_PICTURE.channels;
  for (let channel: number = 0; channel < CORNER_PICTURE.channels; channel += 1) {
    const over: number = (texels[northWest + channel] ?? 0) * (1 - across) + (texels[northEast + channel] ?? 0) * across;
    const under: number = (texels[southWest + channel] ?? 0) * (1 - across) + (texels[southEast + channel] ?? 0) * across;
    out[channel] = over * (1 - along) + under * along;
  }
  return out;
}

export function createPictureShelf(easel: PictureEasel, kept: number = CORNER_PICTURE.kept): PictureReader {
  const shelf: Map<object, CornerPicture> = new Map<object, CornerPicture>();
  const holds = (texture: Texture): boolean => shelf.has(texture.source);
  return {
    holds,
    ready: (texture: Texture): boolean => holds(texture) || easel.ready(texture.image),
    read(texture: Texture): CornerPicture | null {
      const known: CornerPicture | undefined = shelf.get(texture.source);
      if (known !== undefined) {
        shelf.delete(texture.source);
        shelf.set(texture.source, known);
        return known;
      }
      const bytes: PictureBytes | null = easel.bytes(texture.image);
      if (bytes === null) return null;
      const made: CornerPicture = pictureFrom(bytes, texture.colorSpace === SRGBColorSpace, texture.flipY);
      shelf.set(texture.source, made);
      for (const oldest of shelf.keys()) {
        if (shelf.size <= kept) break;
        shelf.delete(oldest);
      }
      return made;
    },
  };
}

type Drawable = HTMLImageElement | ImageBitmap | HTMLCanvasElement;

function drawable(image: unknown): Drawable | null {
  if (typeof HTMLImageElement !== 'undefined' && image instanceof HTMLImageElement) return image.complete && image.naturalWidth > 0 ? image : null;
  if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) return image.width > 0 ? image : null;
  if (typeof HTMLCanvasElement !== 'undefined' && image instanceof HTMLCanvasElement) return image;
  return null;
}

function plainBytes(image: unknown): PictureBytes | null {
  if (typeof image !== 'object' || image === null) return null;
  const data: unknown = Reflect.get(image, 'data');
  const width: unknown = Reflect.get(image, 'width');
  if (!(data instanceof Uint8Array || data instanceof Uint8ClampedArray) || typeof width !== 'number') return null;
  return width > 0 && Number.isInteger(Math.log2(width)) && data.length === width * width * CORNER_PICTURE.stride ? { side: width, bytes: data } : null;
}

let board: CanvasRenderingContext2D | null = null;

function drawnBytes(source: Drawable): PictureBytes | null {
  if (board === null) {
    const canvas: HTMLCanvasElement = document.createElement('canvas');
    canvas.width = CORNER_PICTURE.side;
    canvas.height = CORNER_PICTURE.side;
    board = canvas.getContext('2d', { willReadFrequently: true });
  }
  if (board === null) return null;
  board.imageSmoothingQuality = 'medium';
  board.clearRect(0, 0, CORNER_PICTURE.side, CORNER_PICTURE.side);
  board.drawImage(source, 0, 0, CORNER_PICTURE.side, CORNER_PICTURE.side);
  return { side: CORNER_PICTURE.side, bytes: board.getImageData(0, 0, CORNER_PICTURE.side, CORNER_PICTURE.side).data };
}

export const PICTURES: PictureReader = createPictureShelf({
  ready: (image: unknown): boolean => drawable(image) !== null || plainBytes(image) !== null,
  bytes(image: unknown): PictureBytes | null {
    const source: Drawable | null = drawable(image);
    return source === null ? plainBytes(image) : drawnBytes(source);
  },
});
