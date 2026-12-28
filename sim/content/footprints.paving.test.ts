import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockerGap, propBlockers } from '../nav/grid.ts';
import type { Blocker } from '../nav/grid.ts';
import { loadContent } from './content.ts';
import type { Content, PropDef } from './types.ts';

const content: Content = loadContent();

void test('clock inlays and gutters carry wet stone and metal without blocking a step', (): void => {
  for (const name of ['broken_dial', 'stone_drain']) {
    const prop: PropDef | undefined = content.props.get(name);
    assert.ok(prop);
    assert.deepEqual(propBlockers(prop, 0, 0, 0), []);
    for (const surface of Object.values(prop.surfaces)) {
      const finish = content.surfaces.get(surface);
      assert.ok(finish && finish.normal !== null && finish.orm !== null, surface);
    }
  }
});

void test('the skiff blocks its keel and bow while leaving room along both gunwales', (): void => {
  const boat: PropDef | undefined = content.props.get('stranded_skiff');
  assert.ok(boat);
  for (const turn of [0, 90]) {
    const hull: readonly Blocker[] = propBlockers(boat, 0, 0, turn);
    const blocked = (x: number, z: number): boolean => hull.some((b: Blocker): boolean => blockerGap(b, x, z) < 0);
    assert.ok(blocked(0, 0));
    for (const side of [-1, 1]) {
      assert.ok(turn === 0 ? blocked(side * 1.6, 0) : blocked(0, side * 1.6));
      assert.equal(turn === 0 ? blocked(0, side * 1.6) : blocked(side * 1.6, 0), false);
    }
  }
});
