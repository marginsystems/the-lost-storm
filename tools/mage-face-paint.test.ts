import assert from 'node:assert/strict';
import { test } from 'node:test';
import { irisColor, LID, lidLine, lidShare, lipShare, LIPS, noise, scleraColor, skinColor, type Rgb } from './mage-face-paint.ts';

function luma([r, g, b]: Rgb): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function linear(value: number): number {
  const share: number = Math.min(255, value) / 255;
  return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
}

function redness([r, g, b]: Rgb): number {
  return r - (g + b) / 2;
}

void test('lips are rose, split at the mouth line, and end at the corners', (): void => {
  const cheek: Rgb = skinColor([0.025, 1.335, 0.05], 0);
  for (const y of [LIPS.seam + 0.002, LIPS.seam - 0.0025]) assert.ok(redness(skinColor([0, y, 0.058], 0)) > redness(cheek) + 40);
  assert.ok(lipShare(0.003, LIPS.seam + 0.002)[0] > 0.9 && lipShare(0.003, LIPS.seam + 0.002)[1] === 0);
  assert.ok(lipShare(0.003, LIPS.seam - 0.0025)[1] > 0.9 && lipShare(0.003, LIPS.seam - 0.0025)[0] === 0);
  assert.deepEqual(lipShare(LIPS.half * 1.2, LIPS.seam), [0, 0]);
  for (let along: number = 1; along < 1.2; along += 0.005) {
    const here: number = lipShare(LIPS.half * along, LIPS.seam + 0.0002)[0];
    const next: number = lipShare(LIPS.half * (along + 0.005), LIPS.seam + 0.0002)[0];
    assert.ok(Math.abs(next - here) < 0.03, 'the lip colour is cut off at the mouth corner');
  }
});

void test('the lid line rises from the inner corner and falls to the outer one', (): void => {
  const peak: number = LID.inner + (LID.outer - LID.inner) * LID.peakAt;
  assert.ok(Math.abs(lidLine(LID.inner) - LID.innerY) < 1e-9);
  assert.ok(Math.abs(lidLine(peak) - LID.peak) < 1e-9);
  assert.ok(Math.abs(lidLine(LID.outer) - LID.outerY) < 1e-9);
  assert.ok(lidLine(LID.outer) > lidLine(LID.inner));
});

void test('a lid that closes is shaded skin with a dark rim only at its edge', (): void => {
  const across: number = 0.037;
  const full: number = lidLine(across) - LID.lower;
  const brow: number = luma(skinColor([across, 1.396, 0.05], 0));
  const middle: number = luma(skinColor([across, lidLine(across), 0.05], full * 0.5));
  const rim: number = luma(skinColor([across, lidLine(across), 0.05], full));
  assert.equal(lidShare(across, 0), 0);
  assert.ok(lidShare(across, full) > 0.999);
  assert.ok(middle < brow && middle > 90);
  assert.ok(rim < 60);
});

void test('the iris keeps the red base that the eye dye looks for', (): void => {
  for (let angle: number = 0; angle < Math.PI * 2; angle += 0.1) {
    for (const radius of [0.45, 0.6, 0.75]) {
      const [r, g, b]: Rgb = irisColor(Math.cos(angle) * radius, Math.sin(angle) * radius);
      assert.ok(linear(r) - Math.max(linear(g), linear(b)) > 0.04, `the iris at ${angle.toFixed(1)}, ${radius.toFixed(2)} is not red enough to dye`);
    }
  }
  assert.ok(luma(irisColor(0, 0)) < 20);
  assert.ok(luma(irisColor(0, 0.6)) > luma(irisColor(0, -0.6)) * 1.8);
  assert.ok(luma(irisColor(0.99, 0)) < luma(irisColor(0.6, 0)));
});

void test('the iris grain closes on itself with no seam', (): void => {
  for (const radius of [0.45, 0.6, 0.8]) {
    const above: Rgb = irisColor(-radius, 1e-6);
    const below: Rgb = irisColor(-radius, -1e-6);
    for (const channel of [0, 1, 2] as const) assert.ok(Math.abs(above[channel] - below[channel]) < 0.1);
  }
});

void test('the white of the eye is shaded under the lid', (): void => {
  assert.ok(luma(scleraColor([0.037, lidLine(0.037) - 0.001, 0.05])) < luma(scleraColor([0.037, lidLine(0.037) - 0.012, 0.05])) - 40);
});

void test('the paint is mirrored apart from skin grain, and noise is stable', (): void => {
  const left: Rgb = skinColor([-0.036, 1.355, 0.05], 0);
  const right: Rgb = skinColor([0.036, 1.355, 0.05], 0);
  for (const channel of [0, 1, 2] as const) assert.ok(Math.abs(left[channel] - right[channel]) < 8);
  assert.equal(noise(3.2, 7.7), noise(3.2, 7.7));
});
