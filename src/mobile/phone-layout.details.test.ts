import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chatDock } from '../hideout/chat-dock.ts';
import { HIDEOUT_EMOTES } from '../hideout/emote-bar.ts';
import type { CoveredControls } from './phone-details.ts';
import { coveredByDetails } from './phone-details.ts';
import { phoneEmotes } from './phone-emotes.ts';
import { overlaps, PHONE, phoneLayout } from './phone-layout.ts';
import type { PhoneLayout, PhoneScreen, Rect, SafeInsets } from './phone-layout.ts';

const PLAIN: SafeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const NOTCH: SafeInsets = { top: 0, right: 47, bottom: 21, left: 47 };
const LANDSCAPE: readonly PhoneScreen[] = [
  { width: 844, height: 390, safe: PLAIN },
  { width: 844, height: 390, safe: NOTCH },
  { width: 667, height: 375, safe: PLAIN },
  { width: 640, height: 240, safe: PLAIN },
  { width: 568, height: 320, safe: PLAIN },
  { width: 568, height: 320, safe: NOTCH },
  { width: 480, height: 390, safe: PLAIN },
  { width: 480, height: 250, safe: PLAIN },
];

void test('expanded monster and boss details leave every touch control clear, even when the card scrolls', (): void => {
  for (const screen of LANDSCAPE) {
    for (const menu of [5, 6, 7]) {
      for (const skills of [1, 5, 6]) {
        const layout: PhoneLayout = phoneLayout(screen, { menu, skills, flasks: 2 });
        const card: Rect | null = layout.details;
        const where: string = `${screen.width} × ${screen.height}, inset ${screen.safe.left}, ${menu} menu buttons, ${skills} skills`;
        assert.ok(card !== null, where);
        assert.ok(card.w >= PHONE.targetMinWidth && card.h >= PHONE.detailsCompactHeight, where);
        assert.ok(card.x >= screen.safe.left && card.y >= screen.safe.top, where);
        assert.ok(card.x + card.w <= screen.width - screen.safe.right && card.y + card.h <= screen.height - screen.safe.bottom, where);
        if (layout.hint.y + layout.hint.h === layout.attack.y + layout.attack.h) {
          assert.equal(overlaps(card, layout.toast), false, `toast under details at ${where}`);
          assert.equal(overlaps(card, layout.hint), false, `hint under details at ${where}`);
        }
        for (const control of [layout.life, layout.mana, layout.menu.rect, layout.minimap, layout.target, layout.stick, layout.attack, ...layout.flasks, ...layout.skills]) {
          assert.equal(overlaps(card, control), false, where);
        }
      }
    }
  }
});

void test('tall portrait keeps the inspector aligned with the target and clear of the quest column', (): void => {
  for (const [width, height] of [[375, 667], [390, 844], [402, 714], [402, 874], [430, 932]] as const) {
    const layout: PhoneLayout = phoneLayout({ width, height, safe: PLAIN }, { menu: 7, skills: 5, flasks: 2 });
    const card: Rect | null = layout.details;
    assert.ok(card !== null && layout.quests !== null);
    assert.equal(card.x, layout.target.x);
    assert.ok(card.y >= layout.quests.y + layout.quests.h + PHONE.gap);
    assert.ok(card.w >= PHONE.detailsMinWidth && card.h >= PHONE.detailsMinHeight);
    if (layout.party !== null) assert.equal(overlaps(card, layout.party), false);
    for (const control of [layout.stick, layout.attack, ...layout.flasks, ...layout.skills]) {
      assert.equal(overlaps(card, control), false);
    }
  }
});

function coverage(width: number, height: number): CoveredControls {
  const screen: PhoneScreen = { width, height, safe: PLAIN };
  const layout: PhoneLayout = phoneLayout(screen, { menu: 5, skills: 5, flasks: 2 });
  const dock = chatDock(screen, layout);
  assert.ok(dock !== null);
  const emotes = phoneEmotes(screen, layout, HIDEOUT_EMOTES.length, [dock.chip, dock.sheet]);
  assert.ok(emotes !== null);
  assert.deepEqual(coveredByDetails(null, dock, emotes), { chip: false, sheet: false, emotes: false });
  return coveredByDetails(layout.details, dock, emotes);
}

void test('inspecting a monster hides only overlapping social controls and preserves the Hideout layout', (): void => {
  assert.equal(coverage(568, 320).emotes, true);
  assert.equal(coverage(667, 375).chip, true);
  assert.equal(coverage(844, 390).chip, false);
  assert.equal(coverage(844, 390).sheet, true);
});
