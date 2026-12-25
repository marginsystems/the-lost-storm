import type { QualityName } from '../mobile/quality.ts';
import { artCanvas, type ArtCanvas, greyPixels } from './tree-art/bake.ts';

export interface PictureSize {
  readonly art: number;
  readonly face: number;
}

export interface PictureSizes {
  readonly kept: PictureSize;
  readonly sharp: PictureSize | null;
}

export interface TreePicture {
  readonly faces: Map<string, CanvasImageSource>;
  readonly colour: CanvasImageSource;
  readonly grey: CanvasImageSource | null;
}

const FULL: PictureSize = { art: 128, face: 128 };

export const TREE_PICTURE = {
  field: 128,
  margin: 14,
  span: 100,
  sharpPictures: 48,
  sizes: {
    desktop: { kept: FULL, sharp: null },
    mobile: { kept: { art: 64, face: 80 }, sharp: FULL },
  },
} as const satisfies { readonly sizes: Readonly<Record<QualityName, PictureSizes>> } & Readonly<Record<string, unknown>>;

export function wantsSharp(sizes: PictureSizes, diameter: number): boolean {
  return sizes.sharp !== null && diameter * TREE_PICTURE.field / TREE_PICTURE.span > sizes.kept.face;
}

export async function bakePictures(source: string, size: number): Promise<TreePicture> {
  const image: HTMLImageElement = new Image();
  image.src = source;
  await image.decode();
  const faces: Map<string, CanvasImageSource> = new Map<string, CanvasImageSource>();
  const colour: ArtCanvas | null = artCanvas(size);
  const grey: ArtCanvas | null = artCanvas(size);
  if (colour === null || grey === null) return { faces, colour: image, grey: null };
  colour.pen.drawImage(image, 0, 0, size, size);
  const pixels: ImageData = colour.pen.getImageData(0, 0, size, size);
  greyPixels(pixels.data);
  grey.pen.putImageData(pixels, 0, 0);
  return { faces, colour: colour.image, grey: grey.image };
}

export function bakeFace(size: number, paint: (pen: ArtCanvas['pen']) => void): CanvasImageSource | null {
  const surface: ArtCanvas | null = artCanvas(size);
  if (surface === null) return null;
  const { pen } = surface;
  pen.scale(size / TREE_PICTURE.field, size / TREE_PICTURE.field);
  pen.translate(TREE_PICTURE.margin, TREE_PICTURE.margin);
  pen.lineJoin = 'round';
  paint(pen);
  return surface.image;
}

export function drawBakedFace(pen: CanvasRenderingContext2D, face: CanvasImageSource): void {
  pen.drawImage(face, -TREE_PICTURE.margin, -TREE_PICTURE.margin, TREE_PICTURE.field, TREE_PICTURE.field);
}
