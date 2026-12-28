import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import type { BladeFrame, BladePoint } from './blade-path.ts';
import { strikeOf } from './blade-path.ts';

interface Stroke {
  readonly from: number;
  readonly to: number;
  readonly spin: number;
}

const LOOP = { reach: 2, hilt: 0.5, step: 0.01, end: 0.9, near: 0.03 } as const;
const WIND_UP: Stroke = { from: 0.2, to: 0.4, spin: -15 };
const STRIKE: Stroke = { from: 0.4, to: 0.5, spin: 28 };
const RETURN: Stroke = { from: 0.6, to: 0.7, spin: -30 };

function pointAt(angle: number, reach: number): BladePoint {
  return { x: Math.sin(angle) * reach, y: 1, z: Math.cos(angle) * reach };
}

function swung(strokes: readonly Stroke[]): BladeFrame[] {
  const frames: BladeFrame[] = [];
  let angle: number = 0;
  for (let index: number = 0; index * LOOP.step <= LOOP.end; index += 1) {
    const time: number = index * LOOP.step;
    frames.push({ time, tip: pointAt(angle, LOOP.reach), hilt: pointAt(angle, LOOP.hilt) });
    angle += LOOP.step * (strokes.find((stroke: Stroke): boolean => time >= stroke.from - LOOP.step / 2 && time < stroke.to - LOOP.step / 2)?.spin ?? 0);
  }
  return frames;
}

function covers(strike: readonly BladeFrame[], stroke: Stroke): void {
  const first: number = must(strike[0], 'first frame').time;
  const last: number = must(strike[strike.length - 1], 'last frame').time;
  assert.ok(Math.abs(first - stroke.from) <= LOOP.near, `starts at ${first}`);
  assert.ok(Math.abs(last - stroke.to) <= LOOP.near, `ends at ${last}`);
}

void test('a wind-up that swings the other way is left out, so the light never folds back over itself', (): void => {
  covers(strikeOf(swung([WIND_UP, STRIKE])), STRIKE);
});

void test('the stroke that lands is drawn, not a faster one on the way back', (): void => {
  const frames: readonly BladeFrame[] = swung([STRIKE, RETURN]);
  covers(strikeOf(frames, STRIKE.to), STRIKE);
  covers(strikeOf(frames), RETURN);
});

void test('a late wrist roll cannot steal the trail or shorten the arc at impact', (): void => {
  const roll: Stroke = { from: 0.78, to: 0.82, spin: -140 };
  const frames: readonly BladeFrame[] = swung([STRIKE, roll]);
  covers(strikeOf(frames, STRIKE.to), STRIKE);
  covers(strikeOf(frames), roll);
  assert.deepEqual(strikeOf(swung([roll]), STRIKE.to), []);
});

void test('a full turn of the blade keeps its whole arc', (): void => {
  const spin: Stroke = { from: 0.3, to: 0.5, spin: 28 };
  covers(strikeOf(swung([spin]), spin.to), spin);
});
