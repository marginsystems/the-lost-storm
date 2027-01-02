import { Texture, TextureLoader } from 'three';
import { appleTouchDevice } from '../mobile/apple-touch.ts';

export const BITMAP_DECODE: ImageBitmapOptions = { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' };

const ROW_PROBE = {
  top: [255, 0, 0, 255],
  bottom: [0, 0, 255, 255],
} as const;

export interface BitmapSource<Decoded extends object> {
  fetch(url: string): Promise<Blob>;
  decode(blob: Blob, options: ImageBitmapOptions): Promise<Decoded>;
  flipsRows(): Promise<boolean>;
  close(decoded: Decoded): void;
}

export type ImageLoad = (url: string, loaded: (texture: Texture) => void, failed: () => void) => Texture;

export interface BitmapTextures {
  load(url: string, loaded: (texture: Texture) => void, failed: () => void): Texture;
}

async function browserFlipsRows(): Promise<boolean> {
  const pixels: ImageData = new ImageData(new Uint8ClampedArray([...ROW_PROBE.top, ...ROW_PROBE.bottom]), 1, 2);
  const bitmap: ImageBitmap = await createImageBitmap(pixels, BITMAP_DECODE);
  const canvas: HTMLCanvasElement = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 2;
  const context: CanvasRenderingContext2D | null = canvas.getContext('2d', { willReadFrequently: true });
  if (context === null) {
    bitmap.close();
    return false;
  }
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const top: Uint8ClampedArray = context.getImageData(0, 0, 1, 1).data;
  return top[0] === ROW_PROBE.bottom[0] && top[2] === ROW_PROBE.bottom[2];
}

export function browserBitmaps(): BitmapSource<ImageBitmap> | null {
  if (appleTouchDevice() || typeof createImageBitmap === 'undefined' || typeof fetch === 'undefined' || typeof ImageData === 'undefined') return null;
  return {
    async fetch(url: string): Promise<Blob> {
      const response: Response = await fetch(url);
      if (!response.ok) throw new Error(`${url} answered ${String(response.status)}`);
      return response.blob();
    },
    decode(blob: Blob, options: ImageBitmapOptions): Promise<ImageBitmap> {
      return createImageBitmap(blob, options);
    },
    flipsRows(): Promise<boolean> {
      return browserFlipsRows().catch((): boolean => false);
    },
    close(decoded: ImageBitmap): void {
      decoded.close();
    },
  };
}

export function fetchedInTurn<Decoded extends object>(source: BitmapSource<Decoded> | null, turn: () => Promise<void>): BitmapSource<Decoded> | null {
  if (source === null) return null;
  return {
    async fetch(url: string): Promise<Blob> {
      await turn();
      return source.fetch(url);
    },
    decode: (blob: Blob, options: ImageBitmapOptions): Promise<Decoded> => source.decode(blob, options),
    flipsRows: (): Promise<boolean> => source.flipsRows(),
    close: (decoded: Decoded): void => source.close(decoded),
  };
}

const imageLoader: TextureLoader = new TextureLoader();

export function browserImageLoad(url: string, loaded: (texture: Texture) => void, failed: () => void): Texture {
  return imageLoader.load(url, loaded, undefined, failed);
}

export function createBitmapTextures<Decoded extends object>(source: BitmapSource<Decoded> | null, image: ImageLoad): BitmapTextures {
  if (source === null) return { load: image };
  let flips: Promise<boolean> | null = null;

  const arrive = async (texture: Texture, url: string, loaded: (texture: Texture) => void, failed: () => void): Promise<void> => {
    let released: boolean = false;
    const disposed = (): boolean => released;
    let bitmap: Decoded | null = null;
    texture.addEventListener('dispose', (): void => {
      released = true;
      if (bitmap !== null) source.close(bitmap);
      bitmap = null;
    });
    flips ??= source.flipsRows().catch((): boolean => false);
    if (await flips && !disposed()) {
      try {
        const blob: Blob = await source.fetch(url);
        if (!disposed()) bitmap = await source.decode(blob, BITMAP_DECODE);
      } catch {
        bitmap = null;
      }
    }
    if (disposed()) {
      if (bitmap !== null) source.close(bitmap);
      bitmap = null;
      failed();
      return;
    }
    if (bitmap !== null) {
      texture.flipY = false;
      texture.image = bitmap;
      texture.needsUpdate = true;
      loaded(texture);
      return;
    }
    image(
      url,
      (from: Texture): void => {
        if (disposed()) {
          failed();
          return;
        }
        texture.image = from.image;
        texture.flipY = true;
        texture.needsUpdate = true;
        loaded(texture);
      },
      failed,
    );
  };

  return {
    load(url: string, loaded: (texture: Texture) => void, failed: () => void): Texture {
      const texture: Texture = new Texture();
      void arrive(texture, url, loaded, failed);
      return texture;
    },
  };
}
