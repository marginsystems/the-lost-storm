import type { GateBeat, GateMessage, GateOrder, GatePictureName, GateStart, GateUrls } from './orders.ts';
import { createGatePlayer } from './player.ts';
import type { GatePlayer } from './player.ts';
import { pictureTexture } from './gl-kit.ts';
import type { GateContext, GatePicture, GateTexture } from './gl-kit.ts';
import { createGateRenderer, prepareGate } from './renderer.ts';
import type { GateMoment, GatePictures, GateRenderer } from './renderer.ts';
import { createGateSharpness } from './sharpness.ts';
import type { GateSharpness } from './sharpness.ts';

export const GATE_LIVE = {
  context: { alpha: true, antialias: true, depth: true, premultipliedAlpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: false },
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

export async function loadGatePictures<Bitmap extends { close(): void }, Uploaded>(
  urls: GateUrls,
  fetchBlob: (url: string) => Promise<Blob>,
  decode: (blob: Blob) => Promise<Bitmap>,
  upload: (picture: Bitmap, grey: boolean, mipped: boolean) => Uploaded,
): Promise<Readonly<Record<GatePictureName, Uploaded>>> {
  let uploading: Promise<unknown> = Promise.resolve();
  const send = (url: string, grey: boolean, mipped: boolean): Promise<Uploaded> => fetchBlob(url).then((blob: Blob): Promise<Uploaded> => {
    const sent: Promise<Uploaded> = uploading.then(async (): Promise<Uploaded> => {
      const picture: Bitmap = await decode(blob);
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
    send(urls.sky, false, true),
    send(urls.far, false, true),
    send(urls.posts, false, true),
    send(urls.doors, false, true),
    send(urls.relief, true, true),
    send(urls.bars, false, true),
    send(urls.passage, false, true),
  ]);
  return { plate, shares, depth, sky, far, posts, doors, relief, bars, passage };
}

export function createGateLive(parts: GateLiveParts): GateLive {
  let player: GatePlayer | null = null;
  let resize: ((width: number, height: number) => void) | null = null;
  let waiting: readonly GateOrder[] = [];
  const apply = (order: GateOrder): void => {
    if (player === null || resize === null) {
      waiting = [...waiting, order];
      return;
    }
    if (order.kind === 'size') resize(order.width, order.height);
    else player.order(order);
  };
  const run = (canvas: OffscreenCanvas, renderer: GateRenderer, width: number, height: number): void => {
    let wanted: readonly [number, number] = [width, height];
    let sharpness: GateSharpness = createGateSharpness();
    let last: number | null = null;
    const fit = (): void => {
      canvas.width = Math.max(1, Math.round(wanted[0] * sharpness.scale()));
      canvas.height = Math.max(1, Math.round(wanted[1] * sharpness.scale()));
      renderer.resize(canvas.width, canvas.height);
    };
    fit();
    resize = (nextWidth: number, nextHeight: number): void => {
      wanted = [nextWidth, nextHeight];
      sharpness = createGateSharpness();
      fit();
    };
    const made: GatePlayer = createGatePlayer({ draw: (moment: GateMoment): void => renderer.draw(moment), say: parts.say, chance: Math.random });
    player = made;
    const ordered: readonly GateOrder[] = waiting;
    waiting = [];
    ordered.forEach(apply);
    const frame = (at: number): void => {
      const step: number = last === null ? 0 : at - last;
      last = at;
      if (step > 0 && sharpness.frame(step)) fit();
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
      (blob: Blob): Promise<GatePicture> => createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }),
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
