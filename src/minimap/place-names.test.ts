import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createNameGlide, markBox, nameBox, nameSpot, reachAround } from './place-names.ts';
import type { MapBox, MapMarkSpot, MapSheet, NameSize, NameSpot } from './place-names.ts';

const SHEET: MapSheet = { width: 390, height: 844 };
const NAME: NameSize = { width: 110, height: 14 };
const GAP: number = 3;

function apart(a: MapBox, b: MapBox): boolean {
  return a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
}

function onSheet(box: MapBox): boolean {
  return box.left >= 0 && box.top >= 0 && box.right <= SHEET.width && box.bottom <= SHEET.height;
}

void test('a name sits under its mark when nothing is there', (): void => {
  const mark: MapMarkSpot = { x: 200, y: 300, reach: 8 };
  assert.deepEqual(nameSpot(mark, NAME, GAP, [markBox(mark)], [mark], SHEET), { x: 200, y: 318, side: 'below' });
});

void test('a name clears the quest ring drawn around the same place', (): void => {
  const mark: MapMarkSpot = { x: 200, y: 300, reach: 8 };
  const ring: MapMarkSpot = { x: 200, y: 300, reach: 20 };
  const marks: readonly MapMarkSpot[] = [mark, ring];
  assert.equal(reachAround(mark, marks), 20);
  const spot: NameSpot = nameSpot(mark, NAME, GAP, marks.map(markBox), marks, SHEET);
  assert.ok(apart(nameBox(spot, NAME), markBox(ring)));
});

void test('a name goes to the free side when a person stands under, over or beside its mark', (): void => {
  const mark: MapMarkSpot = { x: 200, y: 300, reach: 8 };
  const under: MapMarkSpot = { x: 206, y: 316, reach: 7 };
  const over: MapMarkSpot = { x: 196, y: 284, reach: 7 };
  const right: MapMarkSpot = { x: 230, y: 300, reach: 7 };
  const cases: readonly { readonly around: readonly MapMarkSpot[]; readonly side: string }[] = [
    { around: [under], side: 'above' },
    { around: [under, over], side: 'right' },
    { around: [under, over, right], side: 'left' },
  ];
  for (const { around, side } of cases) {
    const marks: readonly MapMarkSpot[] = [mark, ...around];
    const spot: NameSpot = nameSpot(mark, NAME, GAP, marks.map(markBox), marks, SHEET);
    assert.equal(spot.side, side);
    for (const other of marks) assert.ok(apart(nameBox(spot, NAME), markBox(other)));
  }
});

void test('a name near an edge of the screen stays whole', (): void => {
  for (const mark of [
    { x: 6, y: 300, reach: 8 },
    { x: 384, y: 300, reach: 8 },
    { x: 200, y: 838, reach: 8 },
    { x: 200, y: 6, reach: 8 },
  ]) {
    const spot: NameSpot = nameSpot(mark, NAME, GAP, [markBox(mark)], [mark], SHEET);
    assert.ok(onSheet(nameBox(spot, NAME)), `${mark.x},${mark.y}`);
  }
});

void test('a name that changes side glides there, and starts in its place when the map opens again', (): void => {
  const glide = createNameGlide();
  assert.deepEqual(glide.settle('Waypoint', { x: 0, y: 20 }), { x: 0, y: 20 });
  glide.step(0.25);
  assert.deepEqual(glide.settle('Waypoint', { x: 0, y: -20 }), { x: 0, y: 10 });
  glide.forget();
  assert.deepEqual(glide.settle('Waypoint', { x: 0, y: -20 }), { x: 0, y: -20 });
});
