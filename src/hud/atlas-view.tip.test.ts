import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AtlasFrame, ScreenPoint, TipSize } from './atlas-view.ts';
import { nearestPlace, tipSpot } from './atlas-view.ts';

const PHONE: AtlasFrame = { width: 390, height: 844, mapWidth: 1600, mapHeight: 1000 };
const TIP: TipSize = { width: 180, height: 60 };
const REACH = 30;
const MARGIN = 8;

function inside(spot: ScreenPoint): boolean {
  return spot.x >= MARGIN && spot.y >= MARGIN && spot.x + TIP.width <= PHONE.width - MARGIN && spot.y + TIP.height <= PHONE.height - MARGIN;
}

void test('the note on a place stays on a phone screen wherever the place lies, and never covers it', (): void => {
  for (const x of [20, 100, 195, 290, 370]) {
    for (const y of [20, 200, 420, 700, 824]) {
      const spot: ScreenPoint = tipSpot({ x, y }, REACH, TIP, PHONE, MARGIN);
      assert.ok(inside(spot), `${x} ${y} ${JSON.stringify(spot)}`);
      const covers: boolean = x > spot.x && x < spot.x + TIP.width && y > spot.y && y < spot.y + TIP.height;
      assert.equal(covers, false, `${x} ${y}`);
    }
  }
});

void test('the note stands to the right of a place while there is room', (): void => {
  assert.deepEqual(tipSpot({ x: 100, y: 420 }, REACH, TIP, PHONE, MARGIN), { x: 130, y: 390 });
});

void test('a thumb that misses a place by a little still picks the nearest one', (): void => {
  const places: readonly ScreenPoint[] = [{ x: 100, y: 100 }, { x: 140, y: 100 }];
  assert.equal(nearestPlace({ x: 118, y: 100 }, places, REACH), 0);
  assert.equal(nearestPlace({ x: 124, y: 112 }, places, REACH), 1);
  assert.equal(nearestPlace({ x: 100, y: 140 }, places, REACH), null);
});
