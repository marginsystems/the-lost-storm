import assert from 'node:assert/strict';
import { test } from 'node:test';
import { overlaps, PHONE, phoneLayout } from './phone-layout.ts';
import type { PhoneLayout, Rect } from './phone-layout.ts';

void test('compact portrait details stay readable above both flasks and the skill rows with Safari bars visible', (): void => {
  for (const [width, height] of [[375, 480], [375, 525], [390, 540], [402, 590]] as const) {
    for (const bottom of [0, 18]) {
      for (const menu of [5, 6, 7]) {
        const safe = { top: 0, right: 0, bottom, left: 0 };
        const layout: PhoneLayout = phoneLayout({ width, height, safe }, { menu, skills: 5, flasks: 2 });
        const card: Rect | null = layout.details;
        const where: string = `${width} × ${height}, bottom inset ${bottom}, ${menu} menu buttons`;
        assert.ok(card !== null, where);
        assert.ok(card.w >= PHONE.detailsMinWidth && card.h >= PHONE.detailsMinHeight, where);
        assert.ok(card.x >= 0 && card.x + card.w <= width && card.y >= layout.target.y + layout.target.h, where);
        if (layout.quests !== null) assert.equal(overlaps(card, layout.quests), false, where);
        const expandedMeter: Rect = { ...layout.meter, h: 4 * 14 };
        for (const control of [expandedMeter, layout.title, layout.banner, layout.menu.rect, layout.minimap, layout.attack, layout.stick, ...layout.flasks, ...layout.skills]) {
          assert.equal(overlaps(card, control), false, where);
        }
      }
    }
  }
});

void test('when the portrait column is full, the alternate row still clears the quest, meter and controls', (): void => {
  for (const [width, height, skills] of [[440, 440, 0], [500, 525, 5], [510, 540, 5]] as const) {
    const safe = { top: 0, right: 0, bottom: 0, left: 0 };
    const layout: PhoneLayout = phoneLayout({ width, height, safe }, { menu: 6, skills, flasks: 2 });
    const card: Rect | null = layout.details;
    assert.ok(layout.quests !== null && card !== null);
    if (layout.party !== null) assert.equal(overlaps(card, layout.party), false);
    assert.ok(card.w >= PHONE.targetMinWidth && card.h >= PHONE.detailsCompactHeight);
    for (const rect of [layout.quests, layout.title, layout.banner, { ...layout.meter, h: PHONE.meterExpandedHeight }, layout.target, layout.menu.rect, layout.minimap, layout.stick, layout.attack, ...layout.skills, ...layout.flasks]) {
      assert.equal(overlaps(card, rect), false, `${width} × ${height} with ${skills} skills`);
    }
  }
});
