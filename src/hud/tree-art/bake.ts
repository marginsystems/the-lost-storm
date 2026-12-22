export const ART_BAKE = {
  size: 128,
  red: 0.2126,
  green: 0.7152,
  blue: 0.0722,
  type: 'image/png',
} as const;

export interface BakedArt {
  readonly colour: string;
  readonly grey: string;
}

export function artSource(css: string): string | null {
  const match: RegExpExecArray | null = /^url\("(.+)"\)$/s.exec(css);
  return match === null ? null : (match[1] ?? null);
}

export function cssImage(source: string): string {
  return `url("${source}")`;
}

export function greyPixels(data: Uint8ClampedArray): void {
  for (let index: number = 0; index + 3 < data.length; index += 4) {
    const light: number = (data[index] ?? 0) * ART_BAKE.red + (data[index + 1] ?? 0) * ART_BAKE.green + (data[index + 2] ?? 0) * ART_BAKE.blue;
    data[index] = light;
    data[index + 1] = light;
    data[index + 2] = light;
  }
}

type ArtPen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface ArtCanvas {
  readonly image: HTMLCanvasElement | OffscreenCanvas;
  readonly pen: ArtPen;
  blob(): Promise<Blob | null>;
}

function offscreenCanvas(size: number): ArtCanvas | null {
  if (typeof OffscreenCanvas === 'undefined') return null;
  try {
    const canvas: OffscreenCanvas = new OffscreenCanvas(size, size);
    const pen: OffscreenCanvasRenderingContext2D | null = canvas.getContext('2d', { willReadFrequently: true });
    if (pen === null) return null;
    return { image: canvas, pen, blob: (): Promise<Blob | null> => canvas.convertToBlob({ type: ART_BAKE.type }).catch((): null => null) };
  } catch {
    return null;
  }
}

function elementCanvas(size: number): ArtCanvas | null {
  const canvas: HTMLCanvasElement = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const pen: CanvasRenderingContext2D | null = canvas.getContext('2d', { willReadFrequently: true });
  if (pen === null) return null;
  return { image: canvas, pen, blob: (): Promise<Blob | null> => new Promise<Blob | null>((resolve: (blob: Blob | null) => void): void => canvas.toBlob(resolve, ART_BAKE.type)) };
}

export function artCanvas(size: number = ART_BAKE.size): ArtCanvas | null {
  return offscreenCanvas(size) ?? elementCanvas(size);
}

async function blobUrl(canvas: ArtCanvas): Promise<string | null> {
  const blob: Blob | null = await canvas.blob();
  return blob === null ? null : URL.createObjectURL(blob);
}

async function drawnArt(source: string, size: number = ART_BAKE.size): Promise<ArtCanvas | null> {
  const image: HTMLImageElement = new Image();
  image.src = source;
  const canvas: ArtCanvas | null = artCanvas(size);
  if (canvas === null) return null;
  await image.decode();
  canvas.pen.drawImage(image, 0, 0, size, size);
  return canvas;
}

export async function bakeArt(source: string): Promise<BakedArt | null> {
  try {
    const canvas: ArtCanvas | null = await drawnArt(source);
    if (canvas === null) return null;
    const { pen } = canvas;
    const colour: string | null = await blobUrl(canvas);
    const pixels: ImageData = pen.getImageData(0, 0, ART_BAKE.size, ART_BAKE.size);
    greyPixels(pixels.data);
    pen.putImageData(pixels, 0, 0);
    const grey: string | null = await blobUrl(canvas);
    if (colour === null || grey === null) return null;
    return { colour, grey };
  } catch {
    return null;
  }
}

export async function bakePicture(source: string, size: number = ART_BAKE.size): Promise<string | null> {
  try {
    const canvas: ArtCanvas | null = await drawnArt(source, size);
    const url: string | null = canvas === null ? null : await blobUrl(canvas);
    if (url === null) return null;
    const loaded: HTMLImageElement = new Image();
    loaded.src = url;
    await loaded.decode();
    return url;
  } catch {
    return null;
  }
}
