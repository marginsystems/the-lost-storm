import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FakeClock, FakeTimers } from '../../test/backend-support.ts';
import { createFakeClock, createFakeTimers, settle } from '../../test/backend-support.ts';
import type { PictureReader, PictureWorkerPort } from './picture-reader.ts';
import { createPictureReader, PICTURE_READER } from './picture-reader.ts';
import type { PictureRequest } from './picture-worker.ts';
import type { PixelArea } from './pixel-readback.ts';

interface Desk {
  readonly reader: PictureReader<string>;
  readonly timers: FakeTimers;
  readonly sent: PictureRequest[];
  readonly launched: () => number;
  readonly ended: () => number;
  readonly closedBitmaps: () => number;
  readonly say: (type: string, data: unknown) => void;
}

const AREA: PixelArea = { x: 0, y: 592, width: 128, height: 128 };
const CANVAS: string = 'studio';

function desk(snapFails: boolean = false, launchFails: boolean = false): Desk {
  const clock: FakeClock = createFakeClock();
  const timers: FakeTimers = createFakeTimers(clock);
  const listeners: Map<string, (event: Event) => void> = new Map<string, (event: Event) => void>();
  const sent: PictureRequest[] = [];
  let launched: number = 0;
  let ended: number = 0;
  let closedBitmaps: number = 0;
  const port: PictureWorkerPort = {
    postMessage: (message: PictureRequest): void => void sent.push(message),
    addEventListener: (type: string, listener: (event: Event) => void): void => void listeners.set(type, listener),
    terminate: (): void => {
      ended += 1;
    },
  };
  const reader: PictureReader<string> = createPictureReader<string>({
    launch: (): PictureWorkerPort => {
      launched += 1;
      if (launchFails) throw new Error('no workers here');
      return port;
    },
    snap: (_source: string, area: PixelArea): Promise<ImageBitmap> =>
      snapFails
        ? Promise.reject(new Error('no bitmaps here'))
        : Promise.resolve({
            width: area.width,
            height: area.height,
            close: (): void => {
              closedBitmaps += 1;
            },
          }),
    timers: timers.timers,
  });
  return {
    reader,
    timers,
    sent,
    launched: (): number => launched,
    ended: (): number => ended,
    closedBitmaps: (): number => closedBitmaps,
    say: (type: string, data: unknown): void => listeners.get(type)?.(type === 'message' ? new MessageEvent(type, { data }) : new Event(type)),
  };
}

void test('each picture gets the answer to its own question, from one worker', async (): Promise<void> => {
  const { reader, sent, say, launched, ended } = desk();
  const sword: Promise<Blob | null> = reader.read(CANVAS, AREA);
  const coat: Promise<Blob | null> = reader.read(CANVAS, AREA);
  await settle();
  assert.equal(launched(), 1);
  const [first, second] = sent.map((request: PictureRequest): number => request.id);
  const swordPng: Blob = new Blob(['sword']);
  const coatPng: Blob = new Blob(['coat']);
  say('message', { id: second, ok: true, png: coatPng });
  say('message', { id: first, ok: true, png: swordPng });
  assert.equal(await sword, swordPng);
  assert.equal(await coat, coatPng);
  assert.equal(ended(), 0);
});

void test('no worker is started until a picture is asked for', (): void => {
  assert.equal(desk().launched(), 0);
});

void test('a worker that says it failed, breaks or answers nonsense is dropped and never asked again', async (): Promise<void> => {
  const endings: readonly (readonly [string, unknown])[] = [['message', { id: 1, ok: false, error: 'no WebGL2' }], ['message', 'nonsense'], ['error', null], ['messageerror', null]];
  await Promise.all(
    endings.map(async ([type, data]: readonly [string, unknown]): Promise<void> => {
      const { reader, say, launched, ended } = desk();
      const asked: Promise<Blob | null> = reader.read(CANVAS, AREA);
      await settle();
      say(type, data);
      assert.equal(await asked, null, type);
      assert.equal(ended(), 1, type);
      assert.equal(await reader.read(CANVAS, AREA), null, type);
      assert.equal(launched(), 1, type);
    }),
  );
});

void test('a worker that never answers is given up on', async (): Promise<void> => {
  const { reader, timers, ended } = desk();
  const asked: Promise<Blob | null> = reader.read(CANVAS, AREA);
  await settle();
  await timers.advance(PICTURE_READER.answerMs);
  assert.equal(await asked, null);
  assert.equal(ended(), 1);
});

void test('a browser without bitmaps or workers reads nothing here', async (): Promise<void> => {
  assert.equal(await desk(true).reader.read(CANVAS, AREA), null);
  assert.equal(await desk(false, true).reader.read(CANVAS, AREA), null);
});

void test('a worker that breaks lets go of a late bitmap', async (): Promise<void> => {
  const { reader, say, closedBitmaps } = desk();
  const asked: Promise<Blob | null> = reader.read(CANVAS, AREA);
  await settle();
  const late: Promise<Blob | null> = reader.read(CANVAS, AREA);
  say('error', null);
  assert.equal(await asked, null);
  assert.equal(await late, null);
  assert.equal(closedBitmaps(), 1);
});
