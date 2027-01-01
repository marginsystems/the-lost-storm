import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PRESETS } from '../settings/settings.ts';
import type { MistDetail, MistSheet } from './mist-detail.ts';
import { MIST_DETAIL, sheetOpacities } from './mist-detail.ts';
import { shadeSize, VOID_VIEW } from './void-view.ts';

const desktop: readonly MistSheet[] = VOID_VIEW.tiers.desktop.layers.map((which: number): MistSheet => ({ which, opacity: VOID_VIEW.layers[which]?.opacity ?? 0 }));
const phone: readonly MistSheet[] = desktop.filter((sheet: MistSheet): boolean => VOID_VIEW.tiers.mobile.layers.some((which: number): boolean => which === sheet.which));

function seenThrough(opacities: readonly (number | null)[]): number {
  return opacities.reduce((left: number, opacity: number | null): number => left * (1 - (opacity ?? 0)), 1);
}

function shaded(detail: MistDetail): number {
  return desktop.filter((sheet: MistSheet): boolean => detail.layers.includes(sheet.which)).length * shadeSize(1152, detail.shadeScale) * shadeSize(572, detail.shadeScale);
}

void test('medium and high keep every layer of mist as it was', (): void => {
  assert.equal(PRESETS.medium.mist, 'full');
  assert.equal(PRESETS.high.mist, 'full');
  sheetOpacities(desktop, MIST_DETAIL.full).forEach((opacity: number | null, index: number): void => assert.ok(Math.abs((opacity ?? 0) - (desktop[index]?.opacity ?? 1)) < 1e-9));
  assert.equal(MIST_DETAIL.full.shadeScale, VOID_VIEW.shadeScale);
});

void test('low leaves two layers of mist out and hides as much with the three that stay', (): void => {
  assert.equal(PRESETS.low.mist, 'light');
  const light: readonly (number | null)[] = sheetOpacities(desktop, MIST_DETAIL.light);
  assert.deepEqual(light.map((opacity: number | null): boolean => opacity !== null), [true, false, true, false, true]);
  assert.ok(Math.abs(seenThrough(light) - seenThrough(sheetOpacities(desktop, MIST_DETAIL.full))) < 1e-9);
  assert.ok(light.every((opacity: number | null): boolean => opacity === null || opacity < 0.75));
});

void test('a phone already draws the three layers, so low changes none of them', (): void => {
  sheetOpacities(phone, MIST_DETAIL.light).forEach((opacity: number | null, index: number): void => assert.ok(Math.abs((opacity ?? 0) - (phone[index]?.opacity ?? 1)) < 1e-9));
});

void test('low shades about a quarter of the mist pixels that high does', (): void => {
  const share: number = shaded(MIST_DETAIL.light) / shaded(MIST_DETAIL.full);
  assert.ok(share > 0.25 && share < 0.28, `${share}`);
});

void test('mist is never left out altogether', (): void => {
  assert.deepEqual(sheetOpacities([{ which: 1, opacity: 0.4 }], MIST_DETAIL.light), [0.4]);
});
