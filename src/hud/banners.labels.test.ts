import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LabelLayer } from './banners.ts';
import { quietExitLabels, ZONE_BANNER_CLASS } from './banners.ts';

interface Marks extends LabelLayer {
  readonly classes: Set<string>;
}

function marks(): Marks {
  const classes: Set<string> = new Set<string>();
  const toggle = (name: string, on?: boolean): boolean => {
    if (on === true) classes.add(name);
    else classes.delete(name);
    return on === true;
  };
  return { classes, classList: { toggle } };
}

void test('the label layer is quiet while a zone banner is up and back to normal after the last one', (): void => {
  const layer: Marks = marks();
  quietExitLabels(layer, 2);
  assert.deepEqual([...layer.classes], [ZONE_BANNER_CLASS]);
  quietExitLabels(layer, 1);
  assert.deepEqual([...layer.classes], [ZONE_BANNER_CLASS]);
  quietExitLabels(layer, 0);
  assert.deepEqual([...layer.classes], []);
});
