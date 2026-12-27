import assert from 'node:assert/strict';
import { test } from 'node:test';
import { barCanvasFrame, barInFrame, HEALTH_BARS, type BarCanvasFrame, type BarPaint } from './health-bars.ts';
import { NAME_PLATES } from './name-plates.ts';
import type { TagSize } from './tag-sizes.ts';

const phone: TagSize = { width: 390, height: 844 };

function bar(x: number, top: number): BarPaint {
  return {
    left: x - HEALTH_BARS.width / 2, top, box: null,
    state: { width: HEALTH_BARS.width, height: HEALTH_BARS.height, fill: 0.5, trail: 0.8 },
  };
}

function named(x: number, top: number, width: number): BarPaint {
  const height: number = NAME_PLATES.majorHeight;
  return { ...bar(x, top), box: { id: 1, major: true, x, y: top - NAME_PLATES.gap - height / 2, width, height } };
}

void test('an empty fight or entirely offscreen pack needs no mobile bar canvas', (): void => {
  assert.equal(barCanvasFrame([], phone, 3, null), null);
  assert.equal(barCanvasFrame([bar(-80, 420), bar(500, 420), bar(140, -50), bar(140, 900)], phone, 3, null), null);
  const hero: BarPaint = bar(195, 422);
  const frame: BarCanvasFrame | null = barCanvasFrame([hero, bar(500, 0), bar(-80, 800)], phone, 3, null);
  assert.ok(frame !== null);
  assert.deepEqual(frame, barCanvasFrame([hero], phone, 3, null));
  assert.equal(frame.scale, 3);
  assert.ok(frame.width * frame.height < phone.width * phone.height * 9 / 20);
});

void test('a moving bar reuses its backing store even as the camera pans', (): void => {
  const first: BarCanvasFrame | null = barCanvasFrame([bar(195, 422)], phone, 3, null);
  assert.ok(first !== null);
  assert.deepEqual(barCanvasFrame([bar(196, 423)], phone, 3, first), first);
  const moved: BarCanvasFrame | null = barCanvasFrame([bar(310, 620)], phone, 3, first);
  assert.ok(moved !== null);
  assert.notEqual(moved.left, first.left);
  assert.notEqual(moved.top, first.top);
  assert.equal(moved.width, first.width);
  assert.equal(moved.height, first.height);
  const pack: BarCanvasFrame | null = barCanvasFrame([bar(195, 422), bar(310, 620)], phone, 3, moved);
  assert.ok(pack !== null);
  assert.ok(pack.width > moved.width && pack.height > moved.height);
  assert.deepEqual(barCanvasFrame([bar(310, 620)], phone, 3, pack), pack);
});

void test('fractional pixel ratios preserve measured names, shadows and the center of the fight', (): void => {
  const scale: number = 2.625;
  const x: number = 184.375;
  const top: number = 412.125;
  const textWidth: number = 238.25;
  const frame: BarCanvasFrame | null = barCanvasFrame([named(x, top, textWidth), bar(195, 455)], phone, scale, null);
  assert.ok(frame !== null);
  assert.equal(frame.scale, scale);
  assert.ok(Number.isInteger(frame.left) && Number.isInteger(frame.top));
  assert.ok(frame.left <= Math.floor((x - textWidth / 2) * scale) - NAME_PLATES.shadowBlur);
  assert.ok(frame.left + frame.width >= Math.ceil((x + textWidth / 2) * scale) + NAME_PLATES.shadowBlur);
  assert.ok(frame.top <= Math.floor((top - NAME_PLATES.gap - NAME_PLATES.majorHeight) * scale) - NAME_PLATES.shadowBlur);
  assert.ok(frame.top + frame.height >= Math.ceil((455 + HEALTH_BARS.height) * scale) + HEALTH_BARS.glowBlur);
});

void test('bars whose centers are offscreen still cover every edge pixel, including a visible name alone', (): void => {
  const view: TagSize = { width: 393, height: 853 };
  const scale: number = 2.25;
  const left: BarCanvasFrame | null = barCanvasFrame([named(-80, 130, 180)], view, scale, null);
  assert.ok(left !== null);
  assert.equal(left.left, 0);
  const edges: BarCanvasFrame | null = barCanvasFrame([bar(1, -1), bar(398, 852.75)], view, scale, left);
  assert.ok(edges !== null);
  assert.equal(edges.left, 0);
  assert.equal(edges.top, 0);
  assert.equal(edges.width, Math.ceil(view.width * scale));
  assert.equal(edges.height, Math.ceil(view.height * scale));
});

void test('a density change discards the previous backing size', (): void => {
  const small: BarCanvasFrame | null = barCanvasFrame([bar(195, 422)], phone, 2, null);
  assert.ok(small !== null && small.width < 780 && small.height < 1688);
  const wide: BarCanvasFrame | null = barCanvasFrame([bar(0, 0), bar(390, 844)], phone, 3, small);
  assert.deepEqual(barCanvasFrame([bar(195, 422)], phone, 2, wide), small);
});

void test('a Descent pack on a native desktop keeps every name at full density and skips distant wounded enemies', (): void => {
  const view: TagSize = { width: 1728, height: 918 };
  const pack: BarPaint[] = [named(844.5, 390.5, 232), bar(780, 446), bar(943, 458)];
  const distant: BarPaint[] = [named(-300, 400, 300), bar(2000, 30), bar(780, -100), bar(944, 1200)];
  assert.equal(barCanvasFrame(distant, view, 2, null), null);
  const frame: BarCanvasFrame | null = barCanvasFrame([...pack, ...distant], view, 2, null);
  assert.ok(frame !== null);
  assert.equal(frame.scale, 2);
  assert.ok(frame.width * frame.height < view.width * view.height * 4 / 10);
  assert.deepEqual(frame, barCanvasFrame(pack, view, 2, null));
  for (const draw of pack) assert.ok(barInFrame(draw, frame));
  for (const draw of distant) assert.equal(barInFrame(draw, frame), false);
});

void test('the cropped surface covers the full length of an overfilled trail, even with its anchor out of view', (): void => {
  const original: BarPaint = bar(-60, 200);
  const extended: BarPaint = { ...original, state: { ...original.state, trail: 3 } };
  const frame: BarCanvasFrame | null = barCanvasFrame([extended], { width: 1728, height: 918 }, 2, null);
  assert.ok(frame !== null);
  assert.equal(frame.left, 0);
  assert.ok(barInFrame(extended, frame));
  assert.equal(barInFrame(original, frame), false);
});
