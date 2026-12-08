import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../sim/content/content.ts';
import type { Content, HeroDef } from '../sim/content/types.ts';
import { heroRig } from '../sim/hero.ts';
import { MAGE_RIG } from '../sim/mage-looks.ts';
import { zoneCharacterNeeds, type CharacterNeeds } from '../sim/wear.ts';
import { createWorld } from '../sim/world/create.ts';
import { must } from '../test/support.ts';
import { contentForMode, CRAZYGAMES_MODE } from './portal-content.ts';

void test('CrazyGames, which leaves the Mage model out, offers no Woman instead of an older body', (): void => {
  const content: Content = loadContent();
  const portal: Content = contentForMode(content, CRAZYGAMES_MODE);
  const ids: ReadonlySet<string> = new Set(portal.player.heroes.map((hero: HeroDef): string => hero.id));
  assert.equal(portal.rigs.has(MAGE_RIG), false);
  assert.equal(ids.has('woman'), false);
  assert.equal(ids.has('man'), true);
  assert.equal(portal.player.heroes.every((hero: HeroDef): boolean => portal.rigs.has(hero.rig)), true);
  assert.equal(contentForMode(content, 'production'), content);
  assert.equal(heroRig(content, 'woman'), MAGE_RIG);
});

void test('a Woman save opened on CrazyGames loads as the Man and asks for no Mage model', (): void => {
  const portal: Content = contentForMode(loadContent(), CRAZYGAMES_MODE);
  const world = createWorld(portal, { now: 0, seed: 1, save: null, hero: 'woman' });
  const zone = must(portal.zones.get(portal.world.opening ?? ''), 'opening zone');
  const needs: CharacterNeeds = zoneCharacterNeeds(portal, zone, null, 'woman');
  assert.equal(heroRig(portal, world.player.hero), heroRig(portal, 'man'));
  assert.equal(needs.rigs.has(MAGE_RIG), false);
});
