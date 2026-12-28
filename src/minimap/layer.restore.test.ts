import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import { exploredCells, revealAround } from '../../sim/world/exploration.ts';
import { must, worldIn } from '../../test/support.ts';
import { createLayerPixels, createLayerUpload, createMapLayer, LAYER, type LayerPixels, type LayerRect } from './layer.ts';

void test('walking through the Hall updates the original pixels without reallocating the map', (): void => {
  const world = worldIn(loadContent(), 'hall_of_time', 1);
  exploredCells(world, world.zone).fill(0);
  const frames: Uint8ClampedArray<ArrayBuffer>[] = [];
  const pixels = createLayerPixels(LAYER, (width: number, height: number): LayerPixels['data'] => {
    const frame = new Uint8ClampedArray(width * height * LAYER.channels);
    frames.push(frame);
    return frame;
  });
  assert.ok(revealAround(world, { x: 16, z: 30 }));
  pixels.update(world);
  const first = must(frames[0], 'first image');
  const old = first.slice();
  assert.ok(revealAround(world, { x: 32, z: 30 }));
  const rect = must(pixels.update(world), 'new cells');
  assert.equal(frames.length, 1);
  assert.equal(pixels.data, first);
  assert.notDeepEqual(first, old);
  assert.ok(old.some((value: number, index: number): boolean => value > 0 && Math.floor(index / LAYER.channels) % pixels.columns < rect.column && first[index] === value));
  world.grid = { ...world.grid };
  pixels.update(world);
  assert.equal(frames.length, 2);
  assert.equal(pixels.data, frames[1]);
});

const terrain = { width: 3, height: 1, data: new Uint8ClampedArray(12), colorSpace: 'srgb', pixelFormat: 'rgba-unorm8' } as const;
const discovery: LayerRect = { column: 2, row: 0, columns: 1, rows: 1 };

function recorder(writes: number[][]): Pick<CanvasRenderingContext2D, 'putImageData'> {
  return {
    putImageData(image: ImageData, x: number, y: number, ...dirty: number[]): void {
      assert.equal(image, terrain);
      assert.equal(x, 0);
      assert.equal(y, 0);
      writes.push(dirty);
    },
  };
}

void test('returning to the page restores all terrain once, even without a discovery or a 2D loss query', (): void => {
  const writes: number[][] = [];
  const pen = recorder(writes);
  const canvas = Object.assign(new EventTarget(), { getContext: (): typeof pen => pen });
  const page: EventTarget = new EventTarget();
  const upload = createLayerUpload(canvas, page);
  createLayerUpload(canvas, page);
  assert.equal(getEventListeners(page, 'visibilitychange').length, 1);
  upload(terrain, discovery);
  upload(terrain, null);
  assert.deepEqual(writes, [[2, 0, 1, 1]]);
  canvas.dispatchEvent(new Event('contextrestored'));
  upload(terrain, null);
  upload(terrain, null);
  page.dispatchEvent(new Event('visibilitychange'));
  page.dispatchEvent(new Event('pageshow'));
  upload(terrain, discovery);
  page.dispatchEvent(new Event('webglcontextrestored'));
  upload(terrain, null);
  upload(terrain, discovery);
  assert.deepEqual(writes, [[2, 0, 1, 1], [], [], [], [2, 0, 1, 1]]);
});

void test('a discovery during a missing or lost 2D context is retried in full before partial updates resume', (): void => {
  const writes: number[][] = [];
  let missing: boolean = true;
  let lost: boolean = false;
  const pen = { ...recorder(writes), isContextLost: (): boolean => lost };
  const canvas = Object.assign(new EventTarget(), { getContext: (): typeof pen | null => (missing ? null : pen) });
  const upload = createLayerUpload(canvas, new EventTarget());
  upload(terrain, discovery);
  missing = false;
  upload(terrain, null);
  lost = true;
  upload(terrain, discovery);
  upload(terrain, null);
  lost = false;
  upload(terrain, null);
  upload(terrain, discovery);
  assert.deepEqual(writes, [[], [], [2, 0, 1, 1]]);
});

const line = (): void => undefined;

void test('Safari can return different views of the same image buffer without erasing previous discoveries', (): void => {
  const world = worldIn(loadContent(), 'hall_of_time', 1);
  exploredCells(world, world.zone).fill(0);
  const writes: ImageData[] = [];
  const pen = {
    putImageData(image: ImageData): void {
      writes.push(image);
    },
  };
  let resets: number = 0;
  const surface = new EventTarget();
  let missing: boolean = false;
  const canvas = Object.assign(surface, { getContext: (): typeof pen | null => (missing ? null : pen) });
  Object.defineProperty(canvas, 'width', { set(_width: number): void { resets += 1; } });
  class SafariImage {
    readonly storage: Uint8ClampedArray<ArrayBuffer>;
    constructor(source: number | Uint8ClampedArray<ArrayBuffer>, height: number) {
      this.storage = typeof source === 'number' ? new Uint8ClampedArray(source * height * LAYER.channels) : source;
    }
    get data(): Uint8ClampedArray<ArrayBuffer> {
      return this.storage.subarray();
    }
  }
  const globals = { document: { createElement: (): typeof canvas => canvas }, window: new EventTarget(), ImageData: SafariImage, Path2D: class { moveTo = line; lineTo = line; } };
  const previous = Object.keys(globals).map((key: string) => ({ key, descriptor: Object.getOwnPropertyDescriptor(globalThis, key) }));
  try {
    for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true });
    const layer = createMapLayer();
    for (const x of [16, 26, 36]) {
      assert.ok(revealAround(world, { x, z: 30 }));
      assert.ok(layer.refresh(world));
    }
    assert.equal(writes.length, 3);
    assert.equal(writes[0], writes[2]);
    missing = true;
    surface.dispatchEvent(new Event('contextrestored'));
    assert.equal(layer.refresh(world), false);
    missing = false;
    assert.equal(layer.refresh(world), true);
    assert.equal(layer.refresh(world), false);
    assert.equal(writes.length, 4);
    assert.equal(writes[0], writes[3]);
    assert.equal(resets, 1);
  } finally {
    for (const { key, descriptor } of previous) {
      if (descriptor === undefined) Reflect.deleteProperty(globalThis, key);
      else Object.defineProperty(globalThis, key, descriptor);
    }
  }
});
