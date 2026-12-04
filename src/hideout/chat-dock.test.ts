import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PhoneCounts, PhoneLayout, PhoneScreen, Rect, SafeInsets } from '../mobile/phone-layout.ts';
import { overlaps, phoneLayout } from '../mobile/phone-layout.ts';
import type { ChatDock } from './chat-dock.ts';
import { CHAT_DOCK, chatDock, docksChat } from './chat-dock.ts';

const NO_INSETS: SafeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const NOTCH_LANDSCAPE: SafeInsets = { top: 0, right: 47, bottom: 21, left: 47 };
const COUNTS: readonly PhoneCounts[] = [
  { skills: 5, flasks: 2, menu: 7 },
  { skills: 6, flasks: 0, menu: 7 },
  { skills: 2, flasks: 1, menu: 6 },
];

const SHORT_LANDSCAPE: readonly PhoneScreen[] = [
  { width: 915, height: 412, safe: NO_INSETS },
  { width: 844, height: 390, safe: NO_INSETS },
  { width: 844, height: 390, safe: NOTCH_LANDSCAPE },
  { width: 932, height: 430, safe: NOTCH_LANDSCAPE },
  { width: 740, height: 360, safe: NO_INSETS },
  { width: 667, height: 375, safe: NO_INSETS },
];

const label = (screen: PhoneScreen, counts: PhoneCounts): string => `${String(screen.width)}x${String(screen.height)} left ${String(screen.safe.left)} with ${String(counts.skills)} skills and ${String(counts.flasks)} flasks`;
const bottom = (rect: Rect): number => rect.y + rect.h;

function docked(screen: PhoneScreen, counts: PhoneCounts): { readonly layout: PhoneLayout; readonly dock: ChatDock } {
  const layout: PhoneLayout = phoneLayout(screen, counts);
  const dock: ChatDock | null = chatDock(screen, layout);
  assert.ok(dock !== null, label(screen, counts));
  return { layout, dock };
}

function controls(layout: PhoneLayout): readonly Rect[] {
  return [layout.stick, layout.attack, ...layout.skills, ...layout.flasks, layout.xp];
}

void test('a short landscape phone docks the chat, a portrait phone, a tablet and a desktop keep the full panel', (): void => {
  for (const screen of SHORT_LANDSCAPE) assert.equal(docksChat(screen), true, `${String(screen.width)}x${String(screen.height)}`);
  for (const screen of [
    { width: 412, height: 915, safe: NO_INSETS },
    { width: 390, height: 844, safe: NO_INSETS },
    { width: 1180, height: 820, safe: NO_INSETS },
    { width: 1920, height: 1080, safe: NO_INSETS },
    { width: 1024, height: 600, safe: NO_INSETS },
  ]) {
    assert.equal(docksChat(screen), false, `${String(screen.width)}x${String(screen.height)}`);
    assert.equal(chatDock(screen, phoneLayout(screen, { skills: 5, flasks: 2, menu: 7 })), null);
  }
});

void test('the folded chip is one short line on the left, clear of every touch control and of the notices that share its row', (): void => {
  for (const screen of SHORT_LANDSCAPE) {
    for (const counts of COUNTS) {
      const { layout, dock } = docked(screen, counts);
      const name: string = label(screen, counts);
      assert.equal(dock.chip.h, CHAT_DOCK.chipHeight, name);
      assert.ok(dock.chip.w >= CHAT_DOCK.chipMinWidth && dock.chip.w <= CHAT_DOCK.chipMaxWidth, name);
      assert.equal(dock.chip.x, layout.life.x, name);
      for (const rect of [...controls(layout), layout.life, layout.mana, layout.menu.rect, layout.minimap, layout.target, layout.meter, layout.banner, layout.hint, layout.toast, layout.bark, layout.invite, ...(layout.quests === null ? [] : [layout.quests])]) {
        assert.equal(overlaps(dock.chip, rect), false, `${name}: chip over ${JSON.stringify(rect)}`);
      }
    }
  }
});

void test('the unfolded sheet stands between the globes and the flasks and never covers a control, a globe, the menu or the map', (): void => {
  for (const screen of SHORT_LANDSCAPE) {
    for (const counts of COUNTS) {
      const { layout, dock } = docked(screen, counts);
      const name: string = label(screen, counts);
      assert.ok(dock.sheet.h >= CHAT_DOCK.chipHeight, name);
      assert.ok(dock.sheet.w <= CHAT_DOCK.sheetMaxWidth && dock.sheet.w >= dock.chip.w, name);
      assert.equal(bottom(dock.sheet), bottom(dock.chip), name);
      assert.equal(dock.sheet.x, dock.chip.x, name);
      assert.ok(dock.sheet.w <= screen.width * 0.4 || dock.sheet.w === dock.chip.w, name);
      for (const rect of [...controls(layout), layout.life, layout.mana, layout.menu.rect, layout.zone, layout.minimap, ...(layout.quests === null ? [] : [layout.quests])]) {
        assert.equal(overlaps(dock.sheet, rect), false, `${name}: sheet over ${JSON.stringify(rect)}`);
      }
    }
  }
});

void test('the docked chat takes a small corner of a short landscape screen', (): void => {
  for (const screen of SHORT_LANDSCAPE) {
    const { dock } = docked(screen, { skills: 5, flasks: 2, menu: 7 });
    const area: number = screen.width * screen.height;
    assert.ok((dock.chip.w * dock.chip.h) / area < 0.02, `${String(screen.width)}x${String(screen.height)} chip`);
    assert.ok((dock.sheet.w * dock.sheet.h) / area < 0.14, `${String(screen.width)}x${String(screen.height)} sheet`);
  }
});

void test('on a very short screen the sheet shrinks rather than climb over the globes', (): void => {
  for (const height of [340, 320]) {
    const screen: PhoneScreen = { width: 640, height, safe: NO_INSETS };
    const { layout, dock } = docked(screen, { skills: 4, flasks: 2, menu: 7 });
    assert.equal(bottom(dock.sheet), bottom(dock.chip), String(height));
    assert.ok(dock.sheet.h >= CHAT_DOCK.chipHeight, String(height));
    for (const rect of [layout.life, layout.mana, ...layout.flasks, layout.stick]) assert.equal(overlaps(dock.sheet, rect), false, `${String(height)}: sheet over ${JSON.stringify(rect)}`);
  }
});

void test('a screen with no room for the chip under the globes keeps the full panel', (): void => {
  for (const height of [300, 280, 260]) {
    const screen: PhoneScreen = { width: 640, height, safe: NO_INSETS };
    assert.equal(chatDock(screen, phoneLayout(screen, { skills: 4, flasks: 2, menu: 7 })), null, String(height));
  }
});
