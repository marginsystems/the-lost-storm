import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { TITLE_ROOM, titleDue } from './title-room.ts';

const TITLE_CSS: string = readFileSync('src/mobile/touch-title.css', 'utf8');

void test('room for an area title is made while the area is still covered, and kept until the title has gone', (): void => {
  assert.equal(titleDue('veiled', false), true);
  assert.equal(titleDue('shown', true), true);
  assert.equal(titleDue('shown', false), false);
});

void test('on a phone the quest lines are out before the title comes and return only once it has left the page', (): void => {
  assert.ok(TITLE_CSS.includes(`body.touch .hud.${TITLE_ROOM.hudClass} > .hud-quests`));
  assert.ok(TITLE_CSS.includes('body.touch .hud:has(> .hud-banners > .banner) > .hud-quests'));
});
