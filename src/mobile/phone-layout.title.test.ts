import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layoutRects, overlaps, PHONE, phoneLayout } from './phone-layout.ts';
import type { NamedRect, PhoneLayout, PhoneScreen, Rect } from './phone-layout.ts';

const PHONES: readonly PhoneScreen[] = [
  { width: 390, height: 844, safe: { top: 47, right: 0, bottom: 34, left: 0 } },
  { width: 360, height: 640, safe: { top: 0, right: 0, bottom: 0, left: 0 } },
  { width: 430, height: 932, safe: { top: 59, right: 0, bottom: 34, left: 0 } },
  { width: 844, height: 390, safe: { top: 0, right: 47, bottom: 21, left: 47 } },
  { width: 844, height: 390, safe: { top: 0, right: 0, bottom: 0, left: 0 } },
  { width: 667, height: 375, safe: { top: 0, right: 0, bottom: 0, left: 0 } },
];

const middleOf = (rect: Rect): number => rect.x + rect.w / 2;

const NARROWEST: number = 360;
const STEPS_ASIDE: ReadonlySet<string> = new Set<string>(['quests', 'banner']);

void test('an area title stands in the middle of the screen, clear of every piece but the quest lines and the Descent line that fade for it', (): void => {
  for (const screen of PHONES) {
    for (const menu of [2, 5]) {
      const layout: PhoneLayout = phoneLayout(screen, { skills: 1, flasks: 1, menu });
      const at: string = `${screen.width}x${screen.height} with ${menu} buttons`;
      assert.equal(middleOf(layout.title), screen.width / 2, at);
      assert.ok(layout.title.w >= PHONE.titleMinWidth, at);
      const pieces: readonly NamedRect[] = [...layoutRects(layout), { name: 'dialogue', rect: layout.dialogue }, { name: 'bark', rect: layout.bark }, { name: 'invite', rect: layout.invite }, ...(layout.party === null ? [] : [{ name: 'party', rect: layout.party }])];
      const touched: readonly string[] = pieces.filter((piece: NamedRect): boolean => overlaps(layout.title, piece.rect)).map((piece: NamedRect): string => piece.name);
      assert.deepEqual(touched.filter((name: string): boolean => !STEPS_ASIDE.has(name)), screen.width === NARROWEST ? ['meter'] : [], at);
    }
  }
});

void test('the frame meter has a line clear of the title, and an upright phone still has room for the party frame', (): void => {
  for (const screen of PHONES.filter((phone: PhoneScreen): boolean => phone.width > NARROWEST)) {
    for (const menu of [3, 6]) {
      const layout: PhoneLayout = phoneLayout(screen, { skills: 3, flasks: 2, menu });
      const at: string = `${screen.width}x${screen.height} with ${menu} buttons`;
      if (screen.height > screen.width) assert.notEqual(layout.party, null, at);
      assert.equal(overlaps(layout.title, layout.meter), false, at);
    }
  }
});

void test('the narrowest phone keeps the party frame and lets the frame meter share the line of the title, which fades it', (): void => {
  for (const screen of PHONES.filter((phone: PhoneScreen): boolean => phone.width === NARROWEST)) {
    const layout: PhoneLayout = phoneLayout(screen, { skills: 3, flasks: 2, menu: 3 });
    assert.notEqual(layout.party, null);
    assert.equal(overlaps(layout.title, layout.meter), true);
  }
});

void test('a screen with no room in the middle keeps the title in the free row', (): void => {
  const layout: PhoneLayout = phoneLayout({ width: 240, height: 420, safe: { top: 0, right: 0, bottom: 0, left: 0 } }, { skills: 1, flasks: 1, menu: 5 });
  assert.deepEqual(layout.title, layout.banner);
});
