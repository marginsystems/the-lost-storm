import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { NamedRect, PhoneScreen } from '../mobile/phone-layout.ts';
import { layoutRects, phoneLayout } from '../mobile/phone-layout.ts';
import type { TagPlace } from './label-edge.ts';
import { placeTag } from './label-edge.ts';
import { LABEL_ROOM, notchBands, withAir } from './label-room.ts';
import type { ScreenRect } from './label-stack.ts';

const PHONES: readonly PhoneScreen[] = [
  { width: 390, height: 844, safe: { top: 47, right: 0, bottom: 34, left: 0 } },
  { width: 390, height: 664, safe: { top: 0, right: 0, bottom: 0, left: 0 } },
  { width: 844, height: 390, safe: { top: 0, right: 47, bottom: 21, left: 47 } },
  { width: 667, height: 375, safe: { top: 0, right: 0, bottom: 0, left: 0 } },
  { width: 320, height: 568, safe: { top: 0, right: 0, bottom: 0, left: 0 } },
];
const NAME: { readonly width: number; readonly height: number } = { width: 130, height: 22 };
const PASSING: ReadonlySet<string> = new Set<string>(['dialogue', 'card', 'toast']);
const SWEEP: { readonly past: number; readonly step: number } = { past: 120, step: 47 };

const apart = (a: ScreenRect, b: ScreenRect): boolean => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
const boxOf = ({ rect }: NamedRect): ScreenRect => ({ left: rect.x, top: rect.y, right: rect.x + rect.w, bottom: rect.y + rect.h });

void test('on every phone a name keeps its air above and below the quest lines and stays out of the notch', (): void => {
  for (const screen of PHONES) {
    const pieces: readonly NamedRect[] = layoutRects(phoneLayout(screen, { skills: 5, flasks: 2, menu: 5 })).filter(({ name }: NamedRect): boolean => !PASSING.has(name));
    const rects: readonly ScreenRect[] = [...pieces.map((piece: NamedRect): ScreenRect => (piece.name === 'quests' ? withAir(boxOf(piece), LABEL_ROOM.textAir) : boxOf(piece))), ...notchBands(screen.safe, screen)];
    for (let x = -SWEEP.past; x <= screen.width + SWEEP.past; x += SWEEP.step) {
      for (let y = -SWEEP.past; y <= screen.height + SWEEP.past; y += SWEEP.step) {
        const spot: TagPlace = placeTag(x, y, NAME.width, NAME.height, screen, rects);
        const box: ScreenRect = { left: spot.x - NAME.width / 2, top: spot.y - NAME.height, right: spot.x + NAME.width / 2, bottom: spot.y };
        const at: string = `${screen.width}x${screen.height} name at ${x},${y}`;
        assert.ok(box.left >= screen.safe.left && box.right <= screen.width - screen.safe.right && box.top >= screen.safe.top && box.bottom <= screen.height, at);
        for (const rect of rects) assert.ok(apart(box, rect), at);
      }
    }
  }
});

void test('a screen with no notch, or a page with no phone controls, adds no bands', (): void => {
  assert.deepEqual(notchBands(null, { width: 1720, height: 1000 }), []);
  assert.deepEqual(notchBands({ top: 0, right: 0, bottom: 34, left: 0 }, { width: 390, height: 664 }), []);
});
