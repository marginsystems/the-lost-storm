import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector2 } from 'three';
import type { CanvasScale, SizedCanvas } from './canvas-scale.ts';
import { createCanvasScale } from './canvas-scale.ts';

interface Drawn {
  readonly canvas: SizedCanvas;
  readonly sized: number[];
}

function canvasAt(ratio: number): Drawn {
  let current: number = ratio;
  let width: number = 402;
  let height: number = 684;
  const sized: number[] = [];
  return {
    canvas: {
      getPixelRatio: (): number => current,
      getSize: (out: Vector2): Vector2 => out.set(width, height),
      setDrawingBufferSize(w: number, h: number, value: number): void {
        width = w;
        height = h;
        current = value;
        sized.push(value);
      },
    },
    sized,
  };
}

void test('the canvas takes the size of the scene, so the last step fills no more pixels than the scene has', (): void => {
  const { canvas, sized }: Drawn = canvasAt(1.25);
  const scale: CanvasScale = createCanvasScale(canvas);
  assert.equal(scale.scaleTo(0.6), true);
  scale.forScene();
  assert.deepEqual(sized, [0.75]);
  assert.equal(canvas.getPixelRatio(), scale.drawn);
});

void test('a new scale waits for the next drawn frame, because sizing a canvas empties it', (): void => {
  const { canvas, sized }: Drawn = canvasAt(1);
  const scale: CanvasScale = createCanvasScale(canvas);
  scale.scaleTo(0.75);
  assert.deepEqual(sized, []);
  assert.equal(scale.drawn, 0.75);
  scale.forScene();
  scale.forScene();
  assert.deepEqual(sized, [0.75]);
});

void test('the lobby gets the whole canvas back, and the scene its own size again', (): void => {
  const { canvas, sized }: Drawn = canvasAt(1.5);
  const scale: CanvasScale = createCanvasScale(canvas);
  scale.scaleTo(0.5);
  scale.forScene();
  scale.forLobby();
  scale.forLobby();
  scale.forScene();
  assert.deepEqual(sized, [0.75, 1.5, 0.75]);
});

void test('the ratio the screen asks for stays known while the scene is drawn smaller', (): void => {
  const { canvas }: Drawn = canvasAt(1.25);
  const scale: CanvasScale = createCanvasScale(canvas);
  scale.scaleTo(0.6);
  scale.forScene();
  assert.equal(scale.whole, 1.25);
  scale.fit(1, 402, 684);
  assert.equal(scale.whole, 1);
  assert.equal(scale.drawn, 0.6);
  assert.equal(canvas.getPixelRatio(), 0.75);
  scale.forScene();
  assert.equal(canvas.getPixelRatio(), 0.6);
});

void test('rotation and a density change resize the buffer once and repeated notifications leave the last frame intact', (): void => {
  const { canvas, sized }: Drawn = canvasAt(1.25);
  const scale: CanvasScale = createCanvasScale(canvas);
  scale.fit(1.25, 402, 684);
  assert.deepEqual(sized, []);
  scale.fit(1, 684, 402);
  scale.fit(1, 684, 402);
  assert.deepEqual(sized, []);
  scale.forScene();
  assert.deepEqual(sized, [1]);
  scale.fit(1, 684, 381);
  assert.deepEqual(sized, [1]);
  scale.forScene();
  assert.deepEqual(sized, [1, 1]);
});

void test('a skipped frame preserves its buffer while the next scene targets use the latest viewport', (): void => {
  const { canvas, sized }: Drawn = canvasAt(1.25);
  const scale: CanvasScale = createCanvasScale(canvas);
  scale.fit(1.25, 402, 683);
  scale.fit(1.25, 684, 402);
  scale.scaleTo(0.5);
  assert.deepEqual([scale.width, scale.height, scale.drawn], [684, 402, 0.625]);
  assert.deepEqual(canvas.getSize(new Vector2()).toArray(), [402, 684]);
  assert.deepEqual(sized, []);
  scale.forScene();
  assert.deepEqual(canvas.getSize(new Vector2()).toArray(), [684, 402]);
  assert.deepEqual(sized, [0.625]);
});

void test('a lobby resize keeps the full canvas until the scene actually draws again', (): void => {
  const { canvas, sized }: Drawn = canvasAt(1.25);
  const scale: CanvasScale = createCanvasScale(canvas);
  scale.scaleTo(0.5);
  scale.forScene();
  scale.forLobby();
  scale.fit(1.25, 402, 684);
  scale.forLobby();
  assert.deepEqual(sized, [0.625, 1.25]);
  scale.fit(1, 684, 402);
  scale.forLobby();
  assert.deepEqual(canvas.getSize(new Vector2()).toArray(), [684, 402]);
  assert.deepEqual(sized, [0.625, 1.25, 1]);
  scale.forScene();
  assert.deepEqual(sized, [0.625, 1.25, 1, 0.5]);
});

void test('the same scale again changes nothing', (): void => {
  const { canvas, sized }: Drawn = canvasAt(1);
  const scale: CanvasScale = createCanvasScale(canvas);
  assert.equal(scale.scaleTo(1), false);
  scale.forScene();
  scale.forLobby();
  assert.deepEqual(sized, []);
});
