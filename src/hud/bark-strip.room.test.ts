import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { TagPlace, ViewSize } from '../render/label-edge.ts';
import { placeTag } from '../render/label-edge.ts';
import { SPOKEN_LINES, textRoom } from '../render/label-room.ts';
import type { ScreenRect } from '../render/label-stack.ts';

const SCREENS: readonly ViewSize[] = [
  { width: 1720, height: 1000 },
  { width: 1280, height: 713 },
  { width: 1024, height: 640 },
];
const NAME: { readonly width: number; readonly height: number } = { width: 150, height: 24 };
const SPEECH: { readonly width: number; readonly height: number; readonly bottom: number } = { width: 640, height: 54, bottom: 190 };
const STEP: number = 41;

void test('the pieces a name keeps clear of are the ones a spoken line is made of', (): void => {
  const source: string = readFileSync(new URL('./bark-strip.ts', import.meta.url), 'utf8');
  for (const selector of SPOKEN_LINES) {
    const names: readonly string[] = selector.split(/[^a-z-]+/).filter((name: string): boolean => name !== '');
    assert.ok(names.length > 1, selector);
    for (const name of names) assert.ok(source.includes(`'${name}'`), `${selector}: ${name}`);
  }
});

void test('on a desktop a name over the world never lands on the words being spoken', (): void => {
  for (const screen of SCREENS) {
    const top: number = screen.height - SPEECH.bottom - SPEECH.height;
    const speech: ScreenRect = { left: (screen.width - SPEECH.width) / 2, right: (screen.width + SPEECH.width) / 2, top, bottom: top + SPEECH.height };
    for (let x: number = 0; x <= screen.width; x += STEP) {
      for (let y: number = 0; y <= screen.height; y += STEP) {
        const spot: TagPlace = placeTag(x, y, NAME.width, NAME.height, screen, [textRoom(speech)]);
        const clear: boolean = spot.x + NAME.width / 2 <= speech.left || spot.x - NAME.width / 2 >= speech.right || spot.y <= speech.top || spot.y - NAME.height >= speech.bottom;
        assert.ok(clear, `${screen.width}x${screen.height} name at ${x},${y}`);
      }
    }
  }
});
