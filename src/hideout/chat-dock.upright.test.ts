import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PhoneCounts, PhoneLayout, PhoneScreen, Rect } from '../mobile/phone-layout.ts';
import { layoutRects, overlaps, PHONE, phoneLayout } from '../mobile/phone-layout.ts';
import type { ChatDock } from './chat-dock.ts';
import { CHAT_DOCK, chatDock, docksChat } from './chat-dock.ts';

const UPRIGHT: readonly PhoneScreen[] = [
  { width: 390, height: 844, safe: { top: 47, right: 0, bottom: 34, left: 0 } },
  { width: 390, height: 664, safe: { top: 0, right: 0, bottom: 0, left: 0 } },
  { width: 430, height: 932, safe: { top: 59, right: 0, bottom: 34, left: 0 } },
  { width: 412, height: 915, safe: { top: 0, right: 0, bottom: 0, left: 0 } },
  { width: 375, height: 667, safe: { top: 0, right: 0, bottom: 0, left: 0 } },
  { width: 360, height: 640, safe: { top: 0, right: 0, bottom: 0, left: 0 } },
];
const COUNTS: readonly PhoneCounts[] = [
  { skills: 0, flasks: 0, menu: 2 },
  { skills: 1, flasks: 1, menu: 6 },
  { skills: 5, flasks: 2, menu: 7 },
];

const bottom = (rect: Rect): number => rect.y + rect.h;

void test('an upright phone folds the chat into one line beside the flasks or the stick, clear of every control and notice', (): void => {
  for (const screen of UPRIGHT) {
    assert.equal(docksChat(screen), true);
    for (const counts of COUNTS) {
      const at: string = `${screen.width}x${screen.height} with ${counts.flasks} flasks`;
      const layout: PhoneLayout = phoneLayout(screen, counts);
      const dock: ChatDock | null = chatDock(screen, layout);
      assert.ok(dock !== null, at);
      assert.ok(dock.chip.w >= CHAT_DOCK.chipMinWidth, at);
      for (const { name, rect } of layoutRects(layout)) assert.equal(overlaps(dock.chip, rect), false, `${at}: chip over ${name}`);
      for (const button of layout.flasks) assert.ok(dock.chip.x - button.x - button.w >= (dock.chip.w > CHAT_DOCK.chipMinWidth ? CHAT_DOCK.thumbGap : PHONE.gap), `${at}: a thumb on the flask reaches the chat`);
    }
  }
});

void test('the open sheet stands above the thumbs, below the hero and beside the menu', (): void => {
  for (const screen of UPRIGHT) {
    for (const counts of COUNTS) {
      const at: string = `${screen.width}x${screen.height} with ${counts.flasks} flasks`;
      const layout: PhoneLayout = phoneLayout(screen, counts);
      const dock: ChatDock | null = chatDock(screen, layout);
      assert.ok(dock !== null, at);
      assert.equal(dock.over, true, at);
      assert.ok(dock.sheet.y > screen.height * 0.35, at);
      for (const rect of [layout.life, layout.mana, layout.minimap, layout.menu.rect, layout.stick, layout.attack, ...layout.skills, ...layout.flasks]) assert.equal(overlaps(dock.sheet, rect), false, at);
      assert.ok(bottom(dock.sheet) <= bottom(dock.chip), at);
    }
  }
});
