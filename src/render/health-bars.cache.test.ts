import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPlateSprites, createPlateWidths, drawBar, lookOf } from './health-bars.ts';
import type { BarFillContext, PlateBlitContext, PlatePaintContext, PlateSprites, PlateWidths, SpriteSurface } from './health-bars.ts';
import type { NamePlate } from './name-plates.ts';

const PLATE_A: NamePlate = { name: 'Risen Reaver', color: '#e8b866', major: true };
const PLATE_B: NamePlate = { name: 'Ash Chanter', color: '#9ab4c8', major: false };

interface FakeSpriteImage {
  readonly id: number;
}

function fakeGradient(): CanvasGradient {
  return {
    addColorStop: (): void => undefined,
  };
}

void test('drawBar caches gradients per context, stop set and bar width while still drawing all three bar layers', (): void => {
  let gradientsCreated: number = 0;
  let rectsDrawn: number = 0;
  let translateX: number = 0;
  let translateY: number = 0;
  const context: BarFillContext = {
    fillStyle: '',
    shadowColor: '',
    shadowBlur: 0,
    createLinearGradient(): CanvasGradient {
      gradientsCreated += 1;
      return fakeGradient();
    },
    fillRect(): void {
      rectsDrawn += 1;
    },
    translate(x: number, y: number): void {
      translateX += x;
      translateY += y;
    },
  };
  const look = lookOf('plain');
  for (let frame: number = 0; frame < 40; frame += 1) {
    drawBar(context, look, 100 + frame, 200, { width: look.width, height: look.height, fill: 0.5, trail: 0.5 });
  }
  assert.equal(gradientsCreated, 3);
  assert.equal(rectsDrawn, 120);
  assert.equal(translateX, 0);
  assert.equal(translateY, 0);
  for (let transient: number = 1; transient <= 80; transient += 1) {
    drawBar(context, look, 100, 200, { width: look.width + transient * 0.123, height: look.height, fill: 0.5, trail: 0.5 });
  }
  const beforeSteady: number = gradientsCreated;
  const settledWidth: number = look.width + 18;
  for (let frame: number = 0; frame < 15; frame += 1) {
    drawBar(context, look, 100 + frame, 200, { width: settledWidth, height: look.height, fill: 0.5, trail: 0.5 });
  }
  assert.equal(gradientsCreated - beforeSteady, 3);
});

void test('plate sprites rasterize text with shadow blur once per distinct plate and scale, then blit via drawImage', (): void => {
  let offscreenFillTexts: number = 0;
  let mainFillTexts: number = 0;
  let blits: number = 0;
  let nextImageId: number = 1;
  const makeSurface = (): SpriteSurface<FakeSpriteImage> => ({
    width: 0,
    height: 0,
    source: { id: nextImageId++ },
    getContext(): PlatePaintContext {
      return {
        font: '',
        textAlign: 'start',
        textBaseline: 'alphabetic',
        shadowColor: '',
        shadowBlur: 0,
        fillStyle: '',
        measureText: (name: string): Pick<TextMetrics, 'width'> => ({ width: name.length * 8 }),
        fillText(): void {
          offscreenFillTexts += 1;
        },
        setTransform: (): void => undefined,
      };
    },
  });
  const target: PlateBlitContext<FakeSpriteImage> = {
    font: '',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    shadowColor: '',
    shadowBlur: 0,
    fillStyle: '',
    measureText: (name: string): Pick<TextMetrics, 'width'> => ({ width: name.length * 8 }),
    fillText(): void {
      mainFillTexts += 1;
    },
    drawImage(): void {
      blits += 1;
    },
  };
  const widths: PlateWidths = createPlateWidths();
  const sprites: PlateSprites<FakeSpriteImage> = createPlateSprites(makeSurface);
  for (let frame: number = 0; frame < 20; frame += 1) {
    assert.equal(sprites.draw(target, PLATE_A, 100, 50, 2, widths), true);
    assert.equal(sprites.draw(target, PLATE_B, 200, 60, 2, widths), true);
  }
  assert.equal(offscreenFillTexts, 2);
  assert.equal(mainFillTexts, 0);
  assert.equal(blits, 40);
  assert.equal(sprites.size, 2);
  sprites.draw(target, PLATE_A, 100, 50, 1.5, widths);
  assert.equal(offscreenFillTexts, 3);
  assert.equal(sprites.size, 1);
  sprites.reset();
  assert.equal(sprites.size, 0);
});
