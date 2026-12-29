import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CornerTerrain } from './corner-terrain.ts';
import { createCornerTerrain } from './corner-terrain.ts';
import type { MapLayer } from './layer.ts';
import type { MapMatrix } from './projection.ts';
import { mapMatrix } from './projection.ts';

const view: MapMatrix = mapMatrix({ scale: 3.6, squash: 0.7, centreX: 92.5, centreY: 92.5, focusX: 20.25, focusZ: 30.2 });
const size = { width: 185, height: 185, ratio: 1.25 } as const;

void test('desktop terrain reuses only a still, exact pixel grid and repaints on discovery and restoration', (): void => {
  const projections: number[][] = [];
  const copies: number[][] = [];
  let lost: boolean = false;
  const cache = Object.assign(new EventTarget(), {
    width: 0,
    height: 0,
    getContext: (): object => ({
      canvas: cache,
      isContextLost: (): boolean => lost,
      setTransform: (): void => undefined,
      clearRect: (): void => undefined,
      transform: (...args: number[]): void => { projections.push(args); },
      drawImage: (): void => undefined,
    }),
  });
  const page = new EventTarget();
  const globals = { document: { createElement: (): typeof cache => cache }, window: page };
  const previous = Object.keys(globals).map((key: string) => ({ key, descriptor: Object.getOwnPropertyDescriptor(globalThis, key) }));
  try {
    for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true });
    const layer: MapLayer = {
      canvas: document.createElement('canvas'),
      width: 80,
      height: 60,
      refresh: (): boolean => false,
      trace: (): void => undefined,
    };
    const terrain: CornerTerrain = createCornerTerrain(layer, false);
    const backing = { width: 231, height: 231 };
    const target: Parameters<CornerTerrain['paint']>[0] = {
      canvas: backing,
      imageSmoothingEnabled: true,
      imageSmoothingQuality: 'high',
      globalCompositeOperation: 'source-over',
      setTransform: (...args: unknown[]): void => { assert.deepEqual(args, [1, 0, 0, 1, 0, 0]); },
      drawImage: (_source: CanvasImageSource, ...args: number[]): void => {
        assert.equal(target.globalCompositeOperation, 'copy');
        copies.push(args);
      },
    };
    const paint = (): boolean => terrain.paint(target, view, size, 1.2);
    assert.equal(paint(), false);
    assert.equal(terrain.paint(target, { ...view }, size, 1.2), true);
    assert.equal(paint(), true);
    assert.deepEqual(projections, [[view.a, view.b, view.c, view.d, view.e, view.f]]);
    assert.deepEqual(copies, [[0, 0], [0, 0]]);
    assert.equal(cache.width, backing.width);
    assert.equal(cache.height, backing.height);
    assert.equal(target.globalCompositeOperation, 'source-over');
    for (const key of ['a', 'b', 'c', 'd', 'e', 'f'] as const) {
      assert.equal(terrain.paint(target, { ...view, [key]: view[key] + 0.0001 }, size, 1.2), false);
      assert.equal(paint(), false);
    }
    for (const key of ['width', 'height', 'ratio'] as const) {
      assert.equal(terrain.paint(target, view, { ...size, [key]: size[key] + 0.01 }, 1.2), false);
      assert.equal(paint(), false);
    }
    assert.equal(terrain.paint(target, view, size, 1.3), false);
    assert.equal(paint(), false);
    assert.equal(projections.length, 1);
    assert.equal(copies.length, 2);
    assert.equal(paint(), true);
    terrain.invalidate();
    assert.equal(paint(), false);
    assert.equal(paint(), true);
    assert.equal(projections.length, 3);
    lost = true;
    assert.equal(paint(), false);
    lost = false;
    assert.equal(paint(), false);
    assert.equal(paint(), true);
    cache.dispatchEvent(new Event('contextrestored'));
    assert.equal(paint(), false);
    assert.equal(paint(), true);
    page.dispatchEvent(new Event('pageshow'));
    assert.equal(paint(), false);
    assert.equal(paint(), true);
    assert.equal(projections.length, 6);
  } finally {
    for (const { key, descriptor } of previous) {
      if (descriptor === undefined) Reflect.deleteProperty(globalThis, key);
      else Object.defineProperty(globalThis, key, descriptor);
    }
  }
});
