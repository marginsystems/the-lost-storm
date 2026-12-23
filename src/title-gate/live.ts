import type { GateBeat, GateMessage, GateOrder, GatePictureName, GateStart, GateUrls } from './orders.ts';
import { createGatePlayer } from './player.ts';
import type { GatePlayer } from './player.ts';
import type { GateContext, GatePicture } from './gl-kit.ts';
import { createGateRenderer } from './renderer.ts';
import type { GateMoment, GatePictures, GateRenderer } from './renderer.ts';

export const GATE_LIVE = {
  context: { alpha: true, antialias: true, depth: true, premultipliedAlpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: false },
  slowMs: 24,
  slowFrames: 24,
  leastScale: 0.5,
  scaleStep: 0.8,
} as const;

export interface GateLiveParts {
  readonly say: (beat: GateBeat) => void;
  readonly nextFrame: (draw: (at: number) => void) => void;
}

export interface GateLive {
  hear(message: GateMessage): void;
}

async function loadPicture(url: string): Promise<GatePicture> {
  const answer: Response = await fetch(url);
  if (!answer.ok) throw new Error(`The gate picture ${url} answered ${answer.status}`);
  return createImageBitmap(await answer.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
}

async function loadPictures(urls: GateUrls): Promise<GatePictures> {
  const load = (name: GatePictureName): Promise<GatePicture> => loadPicture(urls[name]);
  const [plate, shares, depth, sky, far, posts, doors, relief, bars, passage] = await Promise.all([load('plate'), load('shares'), load('depth'), load('sky'), load('far'), load('posts'), load('doors'), load('relief'), load('bars'), load('passage')]);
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
    let scale: number = 1;
    let slow: number = 0;
    let last: number | null = null;
    const fit = (): void => {
      canvas.width = Math.max(1, Math.round(wanted[0] * scale));
      canvas.height = Math.max(1, Math.round(wanted[1] * scale));
      renderer.resize(canvas.width, canvas.height);
    };
    fit();
    resize = (nextWidth: number, nextHeight: number): void => {
      wanted = [nextWidth, nextHeight];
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
      slow = step > GATE_LIVE.slowMs ? slow + 1 : Math.max(0, slow - 1);
      if (slow > GATE_LIVE.slowFrames && scale > GATE_LIVE.leastScale) {
        slow = 0;
        scale = Math.max(GATE_LIVE.leastScale, scale * GATE_LIVE.scaleStep);
        fit();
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
    const pictures: GatePictures = await loadPictures(order.urls);
    run(order.canvas, createGateRenderer(gl, pictures, order.plate), order.width, order.height);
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
