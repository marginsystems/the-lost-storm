import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DialStroke } from './floor-dial-shader.ts';
import { DIAL, dialBody, dialHead, dialStrokes, numeralStrokes } from './floor-dial-shader.ts';

void test('a numeral is written from left to right around its own middle', () => {
  const four: readonly DialStroke[] = numeralStrokes('IIII');
  const places: number[] = four.map((stroke: DialStroke): number => stroke.fromX);
  assert.deepEqual(places, places.toSorted((a: number, b: number): number => a - b));
  assert.ok(Math.abs(places.reduce((sum: number, x: number): number => sum + x, 0)) < 1e-9);
  assert.equal(numeralStrokes('VIII').length, 5);
  assert.equal(numeralStrokes('XII').length, 4);
});

void test('no numeral is wide enough to run into the next hour', () => {
  const room: number = (DIAL.numeralAt * Math.PI) / 12 / DIAL.numeralHalf;
  for (const numeral of DIAL.numerals) {
    const reach: number = Math.max(...numeralStrokes(numeral).flatMap((stroke: DialStroke): number[] => [Math.abs(stroke.fromX), Math.abs(stroke.toX)])) + DIAL.numeralStroke;
    assert.ok(reach < room, `${numeral} reaches ${reach} of ${room}`);
  }
});

void test('the shader holds one entry for each hour and every stroke', () => {
  const { strokes, numerals } = dialStrokes();
  assert.equal(numerals.length, 12);
  assert.ok(dialHead().includes(`uDialStrokes[ ${strokes.length} ]`));
  assert.equal(numerals.at(-1)?.start, strokes.length - (numerals.at(-1)?.count ?? 0));
});

void test('the outer course loses the share the data names, and the inner ones less', () => {
  assert.ok(dialBody().includes(`uDialLost * mix( ${DIAL.lostInner}, 1.0, ( dialCourse - 1.0 ) / ${(DIAL.courses.length - 1).toFixed(1)} )`));
  assert.ok(DIAL.lostInner < 1);
});
