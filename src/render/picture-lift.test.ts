import assert from 'node:assert/strict';
import { test } from 'node:test';
import { liftDark, meanLight, PICTURE_LIFT } from './picture-lift.ts';

function picture(...pixels: readonly (readonly [number, number, number, number])[]): Uint8ClampedArray<ArrayBuffer> {
  const out: Uint8ClampedArray<ArrayBuffer> = new Uint8ClampedArray(new ArrayBuffer(pixels.length * PICTURE_LIFT.channels));
  pixels.forEach((pixel: readonly [number, number, number, number], index: number): void => out.set(pixel, index * PICTURE_LIFT.channels));
  return out;
}

void test('a dark piece of gear is lifted off its dark cell, and keeps its colour', (): void => {
  const dark: Uint8ClampedArray<ArrayBuffer> = picture([48, 40, 32, 255], [60, 50, 40, 255]);
  const before: number = meanLight(dark);
  const lit: Uint8ClampedArray<ArrayBuffer> = liftDark(dark);
  assert.ok(meanLight(lit) > before * 1.3);
  assert.ok(meanLight(lit) <= PICTURE_LIFT.floor + 0.01);
  assert.ok(Math.abs((lit[0] ?? 0) / (lit[2] ?? 1) - 48 / 32) < 0.05);
  assert.equal(lit[3], 255);
});

void test('a picture that is light enough stays exactly as it was drawn', (): void => {
  const light: Uint8ClampedArray<ArrayBuffer> = picture([120, 110, 90, 255], [30, 30, 30, 255]);
  assert.deepEqual(Array.from(liftDark(light)), [120, 110, 90, 255, 30, 30, 30, 255]);
});

void test('the empty part of a picture does not count as dark', (): void => {
  assert.ok(Math.abs(meanLight(picture([0, 0, 0, 0], [255, 255, 255, 255])) - 1) < 1e-6);
  assert.equal(meanLight(picture([0, 0, 0, 0])), 1);
});

void test('the nearer a picture is to light enough, the less it changes', (): void => {
  const lifts: number[] = [30, 45, 60].map((shade: number): number => meanLight(liftDark(picture([shade, shade, shade, 255]))) / (shade / PICTURE_LIFT.white));
  assert.ok((lifts[0] ?? 0) > (lifts[1] ?? 0));
  assert.ok((lifts[1] ?? 0) > (lifts[2] ?? 0));
  assert.ok((lifts[2] ?? 0) >= 1);
});
