import type { Timers } from '../backend/backend.ts';
import type { PixelArea } from './pixel-readback.ts';
import type { PictureReply, PictureRequest } from './picture-worker.ts';

export const PICTURE_READER = {
  answerMs: 4000,
} as const;

export interface PictureWorkerPort {
  postMessage(message: PictureRequest, transfer: Transferable[]): void;
  addEventListener(type: string, listener: (event: Event) => void): void;
  terminate(): void;
}

export interface PictureReaderDeps<Source> {
  readonly launch: () => PictureWorkerPort;
  readonly snap: (source: Source, area: PixelArea) => Promise<ImageBitmap>;
  readonly timers: Timers;
}

export interface PictureReader<Source> {
  read(source: Source, area: PixelArea): Promise<Blob | null>;
  dispose(): void;
}

export function snapCanvas(source: HTMLCanvasElement, area: PixelArea): Promise<ImageBitmap> {
  return createImageBitmap(source, area.x, area.y, area.width, area.height, { premultiplyAlpha: 'premultiply' });
}

function isReply(value: unknown): value is PictureReply {
  if (typeof value !== 'object' || value === null || typeof Reflect.get(value, 'id') !== 'number') return false;
  return Reflect.get(value, 'ok') === true ? Reflect.get(value, 'png') instanceof Blob : Reflect.get(value, 'ok') === false;
}

export function createPictureReader<Source>(deps: PictureReaderDeps<Source>): PictureReader<Source> {
  const waiting: Map<number, (png: Blob | null) => void> = new Map<number, (png: Blob | null) => void>();
  let worker: PictureWorkerPort | null = null;
  let closed: boolean = false;
  let lastId: number = 0;

  const close = (): void => {
    closed = true;
    worker?.terminate();
    worker = null;
    const unanswered: ((png: Blob | null) => void)[] = Array.from(waiting.values());
    for (const answer of unanswered) answer(null);
  };
  const open = (): PictureWorkerPort => {
    const opened: PictureWorkerPort = deps.launch();
    opened.addEventListener('error', close);
    opened.addEventListener('messageerror', close);
    opened.addEventListener('message', (event: Event): void => {
      const reply: unknown = event instanceof MessageEvent ? event.data : null;
      if (!isReply(reply) || !reply.ok) {
        close();
        return;
      }
      waiting.get(reply.id)?.(reply.png);
    });
    return opened;
  };
  const send = (bitmap: ImageBitmap): Promise<Blob | null> => {
    if (closed) {
      bitmap.close();
      return Promise.resolve(null);
    }
    worker ??= open();
    const port: PictureWorkerPort = worker;
    lastId += 1;
    const id: number = lastId;
    return new Promise<Blob | null>((resolve: (png: Blob | null) => void): void => {
      const forget: () => void = deps.timers.after(PICTURE_READER.answerMs, close);
      waiting.set(id, (png: Blob | null): void => {
        forget();
        waiting.delete(id);
        resolve(png);
      });
      port.postMessage({ id, bitmap }, [bitmap]);
    });
  };

  return {
    async read(source: Source, area: PixelArea): Promise<Blob | null> {
      if (closed) return null;
      try {
        return await send(await deps.snap(source, area));
      } catch {
        close();
        return null;
      }
    },
    dispose: close,
  };
}
