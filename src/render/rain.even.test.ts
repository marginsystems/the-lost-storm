import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { RainLayerDef } from './rain.ts';
import { RAIN_LAYERS } from './rain.ts';
import { STREAK_FRAGMENT } from './rain-shaders.ts';

function lightOnRow(centre: number, pixels: number): number {
  let light: number = 0;
  for (let column: number = 0; column < 40; column += 1) light += Math.max(0, 1 - Math.abs((column + 0.5 - centre) / (pixels / 2)));
  return light;
}

function spread(pixels: number): number {
  const rows: number[] = Array.from({ length: 60 }, (_row: unknown, row: number): number => lightOnRow(10.3 + row * 0.09, pixels));
  return Math.max(...rows) - Math.min(...rows);
}

void test('a drop thinner than a pixel is one even line, never a row of dots', (): void => {
  assert.match(STREAK_FRAGMENT, /across = 1\.0 - abs\(vCorner\.x\)/);
  assert.ok(spread(1) > 0.9);
  RAIN_LAYERS.forEach((layer: RainLayerDef): void => {
    assert.ok(spread(layer.minPixels) < 1e-6, layer.name);
  });
});
