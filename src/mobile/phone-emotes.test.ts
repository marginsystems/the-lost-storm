import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatDock } from '../hideout/chat-dock.ts';
import { chatDock } from '../hideout/chat-dock.ts';
import { HIDEOUT_EMOTES } from '../hideout/emote-bar.ts';
import type { PhoneEmotes } from './phone-emotes.ts';
import { phoneEmotes } from './phone-emotes.ts';
import type { PhoneLayout, PhoneScreen, Rect, SafeInsets } from './phone-layout.ts';
import { layoutRects, overlaps, PHONE, phoneLayout } from './phone-layout.ts';

const FLAT: SafeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const TALL: SafeInsets = { top: 47, right: 0, bottom: 34, left: 0 };
const WIDE: SafeInsets = { top: 0, right: 47, bottom: 21, left: 47 };

const SCREENS: readonly PhoneScreen[] = [
  { width: 390, height: 844, safe: TALL },
  { width: 390, height: 664, safe: FLAT },
  { width: 375, height: 812, safe: FLAT },
  { width: 375, height: 667, safe: FLAT },
  { width: 375, height: 548, safe: FLAT },
  { width: 360, height: 640, safe: FLAT },
  { width: 320, height: 568, safe: FLAT },
  { width: 932, height: 430, safe: WIDE },
  { width: 844, height: 390, safe: WIDE },
  { width: 844, height: 390, safe: FLAT },
  { width: 750, height: 340, safe: FLAT },
  { width: 667, height: 375, safe: FLAT },
  { width: 667, height: 325, safe: FLAT },
  { width: 640, height: 360, safe: FLAT },
  { width: 568, height: 320, safe: FLAT },
];

interface Placed {
  readonly screen: PhoneScreen;
  readonly layout: PhoneLayout;
  readonly dock: ChatDock | null;
  readonly emotes: PhoneEmotes;
  readonly where: string;
}

function everyPlace(): Placed[] {
  const placed: Placed[] = [];
  for (const screen of SCREENS) {
    for (let skills = 0; skills <= 6; skills += 1) {
      for (let flasks = 0; flasks <= 2; flasks += 1) {
        for (const menu of [5, 6, 7]) {
          const layout: PhoneLayout = phoneLayout(screen, { skills, flasks, menu });
          const dock: ChatDock | null = chatDock(screen, layout);
          const emotes: PhoneEmotes | null = phoneEmotes(screen, layout, HIDEOUT_EMOTES.length, dock === null ? [] : [dock.chip, dock.sheet]);
          const where: string = `${screen.width}x${screen.height} with ${skills} skills, ${flasks} flasks, ${menu} menu buttons`;
          assert.ok(emotes !== null, `no place at ${where}`);
          placed.push({ screen, layout, dock, emotes, where });
        }
      }
    }
  }
  return placed;
}

const inside = (rect: Rect, screen: PhoneScreen): boolean =>
  rect.x >= screen.safe.left && rect.y >= screen.safe.top && rect.x + rect.w <= screen.width - screen.safe.right && rect.y + rect.h <= screen.height - screen.safe.bottom;

void test('the phone Emotes button covers no other piece, the chat included, at any phone size or control count', (): void => {
  for (const { screen, layout, dock, emotes, where } of everyPlace()) {
    for (const { name, rect } of layoutRects(layout)) assert.equal(overlaps(emotes.button, rect), false, `${name} at ${where}`);
    for (const rect of [layout.bark, layout.invite, layout.party, dock?.chip ?? null, dock?.sheet ?? null]) assert.ok(rect === null || !overlaps(emotes.button, rect), where);
    assert.ok(inside(emotes.button, screen), where);
  }
});

void test('the phone Emotes button is thumb sized', (): void => {
  for (const { emotes, where } of everyPlace()) assert.ok(Math.min(emotes.button.w, emotes.button.h) >= PHONE.flaskButton, where);
});

void test('the emote tray opens inside the screen, clear of its own button', (): void => {
  for (const { screen, emotes, where } of everyPlace()) {
    assert.ok(inside(emotes.tray, screen), `${where}: ${JSON.stringify(emotes)}`);
    assert.equal(overlaps(emotes.tray, emotes.button), false, where);
  }
});

void test('a screen between the listed sizes, a tablet included, never puts the button on another piece', (): void => {
  for (let width = 300; width <= 1200; width += 45) {
    for (let height = 300; height <= 1200; height += 45) {
      const screen: PhoneScreen = { width, height, safe: FLAT };
      const layout: PhoneLayout = phoneLayout(screen, { skills: 6, flasks: 2, menu: 7 });
      const emotes: PhoneEmotes | null = phoneEmotes(screen, layout, HIDEOUT_EMOTES.length, []);
      if (emotes === null) continue;
      for (const { name, rect } of layoutRects(layout)) assert.equal(overlaps(emotes.button, rect), false, `${name} at ${width}x${height}`);
    }
  }
});

void test('a screen with no free place has no phone Emotes button', (): void => {
  const screen: PhoneScreen = { width: 390, height: 844, safe: TALL };
  const layout: PhoneLayout = phoneLayout(screen, { skills: 6, flasks: 2, menu: 7 });
  assert.equal(phoneEmotes(screen, layout, HIDEOUT_EMOTES.length, [{ x: 0, y: 0, w: 390, h: 844 }]), null);
});
