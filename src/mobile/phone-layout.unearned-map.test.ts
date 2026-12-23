import assert from 'node:assert/strict';
import { test } from 'node:test';
import { phoneLayout } from './phone-layout.ts';
import type { PhoneLayout, PhoneScreen, Rect } from './phone-layout.ts';

const SCREENS: readonly PhoneScreen[] = [
  { width: 390, height: 844, safe: { top: 47, right: 0, bottom: 34, left: 0 } },
  { width: 390, height: 664, safe: { top: 0, right: 0, bottom: 0, left: 0 } },
  { width: 844, height: 390, safe: { top: 0, right: 47, bottom: 21, left: 47 } },
  { width: 568, height: 320, safe: { top: 0, right: 0, bottom: 0, left: 0 } },
];

function apart(a: Rect, b: Rect): boolean {
  return a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
}

void test('before the minimap is earned the quest lines stay below the notch and off the orbs and the menu', (): void => {
  for (const screen of SCREENS) {
    const layout: PhoneLayout = phoneLayout(screen, { skills: 2, flasks: 1, menu: 6 });
    if (layout.quests === null) continue;
    const lines: Rect = { ...layout.quests, y: layout.questsWithoutMap, h: 60 };
    assert.ok(lines.y >= screen.safe.top, `${screen.width}x${screen.height}`);
    assert.ok(lines.y <= layout.quests.y, `${screen.width}x${screen.height}`);
    for (const other of [layout.life, layout.mana, layout.menu.rect]) assert.ok(apart(lines, other), `${screen.width}x${screen.height}`);
  }
});
