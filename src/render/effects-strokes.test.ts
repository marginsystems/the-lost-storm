import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { Color, Mesh } from 'three';
import type { Group } from 'three';
import type { AddTransient } from './effects-transients.ts';
import { AURA_FRONT } from './aura-front.ts';
import { createStrokes, ringLook, ringWidth, STROKES } from './effects-strokes.ts';

interface Added {
  readonly object: Mesh | Group;
  readonly duration: number;
  readonly tick: (t: number) => void;
  readonly owner: number | null;
}

function at(entries: readonly Added[], index: number): Added {
  return must(entries[index], `entry ${index}`);
}

function recorder(): { readonly added: Added[]; readonly add: AddTransient } {
  const added: Added[] = [];
  return {
    added,
    add: (object: Mesh | Group, duration: number, tick: (t: number) => void, owner: number | null): void => {
      added.push({ object, duration, tick, owner });
    },
  };
}

void test('a ring lasts the asked time, belongs to nobody and can be ticked through its life', (): void => {
  const { added, add } = recorder();
  createStrokes(add).ring(3, 4, 2, new Color(0xffffff), 0.42);
  assert.equal(added.length, 1);
  assert.equal(at(added, 0).duration, 0.42);
  assert.equal(at(added, 0).owner, null);
  assert.equal(at(added, 0).object.position.x, 3);
  assert.equal(at(added, 0).object.position.z, 4);
  for (const t of [0, 0.5, 1]) at(added, 0).tick(t);
});

void test('a small ring is a soft burst of light with a ragged edge, and only a wide one is a thin wave over a clear floor', (): void => {
  const small = ringLook(1.6);
  const wide = ringLook(STROKES.waveRadius * 2);
  assert.ok(small.fill > small.band * 2);
  assert.ok(small.wobble / 1.6 > STROKES.burst.wobble * 0.99);
  assert.equal(wide.band, 1);
  assert.ok(wide.fill < 0.1);
  assert.equal(wide.width, ringWidth(STROKES.waveRadius * 2));
  for (let radius: number = 1; radius < STROKES.waveRadius; radius += 0.5) assert.ok(ringLook(radius).band <= ringLook(radius + 0.5).band, String(radius));
});

void test('a front spreads out from where it was asked for, in parts that all end together', (): void => {
  const { added, add } = recorder();
  createStrokes(add).front(3, 4, 4.4, new Color(0xffbd54));
  assert.ok(added.length > 1);
  for (const { object, duration, owner, tick } of added) {
    assert.deepEqual([duration, owner, object.position.x, object.position.z], [AURA_FRONT.time, null, 3, 4]);
    for (const t of [0, 0.5, 1]) tick(t);
  }
});

void test('a gather lasts as long as asked and stands where it was asked for', (): void => {
  const { added, add } = recorder();
  createStrokes(add).gather(3, 4, new Color(0xd8402e), 0.46);
  assert.ok(added.length > 1);
  for (const { object, duration, owner, tick } of added) {
    assert.deepEqual([duration, owner, object.position.x, object.position.z], [0.46, null, 3, 4]);
    for (const t of [0, 0.5, 1]) tick(t);
  }
});

void test('a rake cuts three claw marks side by side, each reaching further than the last', (): void => {
  const { added, add } = recorder();
  createStrokes(add).rake(2, 3, { x: 1, z: 0 }, 1.6, new Color(0xffffff));
  const reaches: number[] = added.map(({ object }): number => {
    assert.ok(object instanceof Mesh);
    object.geometry.computeBoundingSphere();
    return object.geometry.boundingSphere?.radius ?? 0;
  });
  assert.equal(reaches.length, 3);
  assert.ok(reaches.every((reach: number, index: number): boolean => index === 0 || reach > (reaches[index - 1] ?? 0)));
  for (const entry of added) assert.deepEqual([entry.duration, entry.object.position.x, entry.object.position.z], [STROKES.slashTime, 2, 3]);
});

void test('a mirrored slash flips its scale and a click marker lasts its own time', (): void => {
  const { added, add } = recorder();
  const strokes = createStrokes(add);
  strokes.slash(0, 0, { x: 1, z: 0 }, 2, 90, new Color(0xffffff), true);
  strokes.slash(0, 0, { x: 1, z: 0 }, 2, 90, new Color(0xffffff), false);
  strokes.clickMarker(1, 1, true);
  strokes.mark(1, 1, 1, new Color(0xffffff), 0.7);
  assert.equal(at(added, 0).object.scale.x, -1);
  assert.equal(at(added, 1).object.scale.x, 1);
  assert.equal(at(added, 2).duration, 0.4);
  assert.equal(at(added, 3).duration, 0.7);
  for (const entry of added) entry.tick(0.5);
});
