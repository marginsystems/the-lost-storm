import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { NamedRect, PhoneLayout, PhoneScreen } from '../mobile/phone-layout.ts';
import { layoutRects, phoneLayout } from '../mobile/phone-layout.ts';
import type { TagPlace } from './label-edge.ts';
import { placeTag } from './label-edge.ts';
import { notchBands, SMALL_CARDS, textRoom } from './label-room.ts';
import type { ScreenRect } from './label-stack.ts';

const PHONES: readonly PhoneScreen[] = [
  { width: 390, height: 844, safe: { top: 47, right: 0, bottom: 34, left: 0 } },
  { width: 390, height: 664, safe: { top: 0, right: 0, bottom: 0, left: 0 } },
  { width: 844, height: 390, safe: { top: 0, right: 47, bottom: 21, left: 47 } },
  { width: 667, height: 375, safe: { top: 0, right: 0, bottom: 0, left: 0 } },
];
const NAME: { readonly width: number; readonly height: number } = { width: 150, height: 40 };
const PASSING: ReadonlySet<string> = new Set<string>(['dialogue', 'card', 'banner', 'target', 'meter', 'toast', 'hint', 'party', 'invite', 'bark']);
const MOMENTS: readonly (readonly string[])[] = [['toast'], ['toast', 'hint'], ['toast', 'target'], ['bark', 'target']];
const AIRY: ReadonlySet<string> = new Set<string>(['quests', 'bark']);
const STEP: number = 39;

const boxOf = ({ rect }: NamedRect): ScreenRect => ({ left: rect.x, top: rect.y, right: rect.x + rect.w, bottom: rect.y + rect.h });
const inTheWay = (screen: PhoneScreen, moment: readonly string[]): readonly ScreenRect[] => {
  const layout: PhoneLayout = phoneLayout(screen, { skills: 5, flasks: 2, menu: 5 });
  const pieces: readonly NamedRect[] = [...layoutRects(layout), { name: 'bark', rect: layout.bark }].filter(({ name }: NamedRect): boolean => !PASSING.has(name) || moment.includes(name));
  for (const name of moment) assert.ok(pieces.some((piece: NamedRect): boolean => piece.name === name), name);
  return [...pieces.map((piece: NamedRect): ScreenRect => (AIRY.has(piece.name) ? textRoom(boxOf(piece)) : boxOf(piece))), ...notchBands(screen.safe, screen)];
};
const apart = (a: ScreenRect, b: ScreenRect): boolean => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;

void test('a small card or a spoken line on a phone never covers the name or title of someone in the world', (): void => {
  for (const [screen, moment] of PHONES.flatMap((phone: PhoneScreen): [PhoneScreen, readonly string[]][] => MOMENTS.map((names: readonly string[]): [PhoneScreen, readonly string[]] => [phone, names]))) {
    const rects: readonly ScreenRect[] = inTheWay(screen, moment);
    for (let x: number = 0; x <= screen.width; x += STEP) {
      for (let y: number = 0; y <= screen.height; y += STEP) {
        const spot: TagPlace = placeTag(x, y, NAME.width, NAME.height, screen, rects);
        const box: ScreenRect = { left: spot.x - NAME.width / 2, top: spot.y - NAME.height, right: spot.x + NAME.width / 2, bottom: spot.y };
        for (const rect of rects) assert.ok(apart(box, rect), `${screen.width}x${screen.height} ${moment.join('+')} name at ${x},${y}`);
      }
    }
  }
});

void test('every small card is only in the way while it is shown', (): void => {
  for (const card of SMALL_CARDS) assert.match(card, /\.on$|\.shown$|:not\(\.leaving\)$|\[data-shown='on'\]$|\.chat-chip$/);
});
