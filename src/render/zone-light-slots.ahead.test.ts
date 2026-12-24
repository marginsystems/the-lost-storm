import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PointLight } from 'three';
import { showLightSlots, withLightSlots } from './zone-light-slots.ts';

const shown = (slots: readonly PointLight[]): number => slots.filter((light: PointLight): boolean => light.visible).length;

void test('the lamps of another quality show only while the work runs', (): void => {
  const slots: PointLight[] = Array.from({ length: 6 }, (): PointLight => new PointLight());
  showLightSlots(slots, 4);
  assert.equal(withLightSlots(slots, 2, (): number => shown(slots)), 2);
  assert.equal(shown(slots), 4);
  assert.throws((): void => withLightSlots(slots, 6, (): void => {
    throw new Error('compile failed');
  }));
  assert.equal(shown(slots), 4);
});
