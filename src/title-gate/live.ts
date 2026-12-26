import type { GateBeat, GateMessage, GateOrder, GatePictureName, GateStart, GateUrls } from './orders.ts';
import { createGatePlayer } from './player.ts';
import type { GatePlayer } from './player.ts';
import { GATE_SKY_CROP, STORM_SKY, type SkyCrop } from './panorama.ts';
import { pictureTexture } from './gl-kit.ts';
import type { GateContext, GatePicture, GateTexture } from './gl-kit.ts';
import { createGateRenderer, prepareGate } from './renderer.ts';
import type { GateMoment, GatePictures, GateRenderer } from './renderer.ts';
import { createGateSharpness } from './sharpness.ts';
import type { GateSharpness } from './sharpness.ts';

export const GATE_LIVE = {
  context: { alpha: true, antialias: true, depth: true, premultipliedAlpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: false },
  decode: { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' },
} as const;

export interface GateLiveParts {
  readonly say: (beat: GateBeat) => void;
  readonly nextFrame: (draw: (at: number) => void) => void;
}

export interface GateLive {
  hear(message: GateMessage): void;
}

async function fetchPicture(url: string): Promise<Blob> {
  const answer: Response = await fetch(url);
  if (!answer.ok) throw new Error(`The gate picture ${url} answered ${answer.status}`);
  return answer.blob();
}

async function decodePicture(blob: Blob, crop: SkyCrop | null): Promise<GatePicture> {
  if (crop === null) return createImageBitmap(blob, GATE_LIVE.decode);
  const x: number = (STORM_SKY.width - crop.width) / 2;
  const y: number = (STORM_SKY.height - crop.height) / 2;
  try {
    return await createImageBitmap(blob, x, y, crop.width, crop.height, GATE_LIVE.decode);
  } catch {
    return createImageBitmap(blob, GATE_LIVE.decode);
  }
}

export async function loadGatePictures<Bitmap extends { close(): void }, Uploaded>(
  urls: GateUrls,
  fetchBlob: (url: string) => Promise<Blob>,
  decode: (blob: Blob, crop: SkyCrop | null) => Promise<Bitmap>,
  upload: (picture: Bitmap, grey: boolean, mipped: boolean) => Uploaded,
): Promise<Readonly<Record<GatePictureName, Uploaded>>> {
  let uploading: Promise<unknown> = Promise.resolve();
  const send = (url: string, grey: boolean, mipped: boolean, crop: SkyCrop | null = null): Promise<Uploaded> => fetchBlob(url).then((blob: Blob): Promise<Uploaded> => {
    const sent: Promise<Uploaded> = uploading.then(async (): Promise<Uploaded> => {
      const picture: Bitmap = await decode(blob, crop);
      try {
        return upload(picture, grey, mipped);
      } finally {
        picture.close();
      }
    });
    uploading = sent;
    return sent;
  });
  const [plate, shares, depth, sky, far, posts, doors, relief, bars, passage] = await Promise.all([
    send(urls.plate, false, true),
    send(urls.shares, true, false),
    send(urls.depth, false, false),
    send(urls.sky, false, true, GATE_SKY_CROP),
    send(urls.far, false, true),
    send(urls.posts, false, true),
    send(urls.doors, false, true),
    send(urls.relief, true, true),
    send(urls.bars, false, true),
    send(urls.passage, false, true),
  ]);
  return { plate, shares, depth, sky, far, posts, doors, relief, bars, passage };
}

export function fitGateCanvas(canvas: Pick<OffscreenCanvas, 'width' | 'height'>, width: number, height: number): void {
  if (width < canvas.width) canvas.width = width;
  if (height !== canvas.height) canvas.height = height;
  if (width > canvas.width) canvas.width = width;
}

export function createGateLive(parts: GateLiveParts): GateLive {
  let player: GatePlayer | null = null;
  let resize: ((width: number, height: number) => void) | null = null;
  const waiting: GateOrder[] = [];
  const apply = (order: GateOrder): void => {
    if (player === null || resize === null) {
      waiting.push(order);
      return;
    }
    if (order.kind === 'size') resize(order.width, order.height);
    else player.order(order);
  };
  const run = (canvas: OffscreenCanvas, renderer: GateRenderer, width: number, height: number): void => {
    let wanted: readonly [number, number] = [width, height];
    let sharpness: GateSharpness = createGateSharpness();
    let last: number | null = null;
    let changed: boolean = true;
    resize = (nextWidth: number, nextHeight: number): void => {
      if (nextWidth === wanted[0] && nextHeight === wanted[1]) return;
      wanted = [nextWidth, nextHeight];
      sharpness = createGateSharpness();
      changed = true;
    };
    const made: GatePlayer = createGatePlayer({ draw: (moment: GateMoment): void => renderer.draw(moment), say: parts.say, chance: Math.random });
    player = made;
    waiting.forEach(apply);
    waiting.length = 0;
    const frame = (at: number): void => {
      const step: number = last === null ? 0 : at - last;
      last = at;
      if (changed || (step > 0 && sharpness.frame(step))) {
        changed = false;
        const scale: number = sharpness.scale();
        fitGateCanvas(canvas, Math.max(1, Math.round(wanted[0] * scale)), Math.max(1, Math.round(wanted[1] * scale)));
        renderer.resize(canvas.width, canvas.height);
      }
      made.frame(step / 1000);
      parts.nextFrame(frame);
    };
    parts.nextFrame(frame);
  };
  const start = async (order: GateStart): Promise<void> => {
    const gl: GateContext | null = order.canvas.getContext('webgl2', GATE_LIVE.context);
    if (gl === null) throw new Error('The gate has no WebGL 2');
    order.canvas.addEventListener('webglcontextlost', (): void => parts.say('failed'));
    const finish = prepareGate(gl);
    const pictures: GatePictures = await loadGatePictures(
      order.urls,
      fetchPicture,
      decodePicture,
      (picture: GatePicture, grey: boolean, mipped: boolean): GateTexture => pictureTexture(gl, picture, grey, mipped),
    );
    run(order.canvas, createGateRenderer(gl, pictures, order.plate, finish()), order.width, order.height);
  };
  return {
    hear(message: GateMessage): void {
      if (message.kind !== 'start') {
        apply(message);
        return;
      }
      void start(message).catch((): void => parts.say('failed'));
    },
  };
}
